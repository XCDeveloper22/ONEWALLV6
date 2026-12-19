import JSZip from 'jszip';

export type AttachmentDisplayKind = 'pdf' | 'pptx' | 'docx' | 'xlsx' | 'image' | 'text';

export interface ProcessedAttachment {
  id: string;
  name: string;
  displayKind: AttachmentDisplayKind;
  detail: string;
  /** Inline multimodal payload sent to Gemini (used for PDF and images). */
  inline?: {
    name: string;
    mimeType: string;
    kind: 'document' | 'image';
    base64: string;
  };
  /** Preview data URL shown only in the live composer for images (not persisted to localStorage). */
  previewUrl?: string;
  /** Extracted text context sent inside system reference material (used for PPTX, DOCX, XLSX, text/code). */
  textContext?: string;
}

export interface PersistedAttachmentMeta {
  name: string;
  kind: AttachmentDisplayKind;
  detail?: string;
}

export const MAX_ATTACHMENTS_PER_MESSAGE = 4;
const MAX_PDF_BYTES = 8 * 1024 * 1024; // 8 MB raw (~10.7 MB base64)
const MAX_IMAGE_BYTES = 6 * 1024 * 1024; // 6 MB raw
const MAX_OFFICE_BYTES = 20 * 1024 * 1024; // 20 MB zipped OOXML file
const MAX_TEXT_BYTES = 500 * 1024; // 500 KB plain text/code
const MAX_EXTRACTED_CHARS_PER_FILE = 32000;

export const FILE_INPUT_ACCEPT = [
  '.pdf',
  '.pptx',
  '.ppt',
  '.docx',
  '.doc',
  '.xlsx',
  '.xls',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.bmp',
  '.avif',
  '.svg',
  '.txt',
  '.md',
  '.markdown',
  '.csv',
  '.json',
  '.js',
  '.jsx',
  '.ts',
  '.tsx',
  '.py',
  '.sql',
  '.html',
  '.css',
  '.xml',
  '.yaml',
  '.yml',
].join(',');

const TEXT_EXT_RE = /\.(txt|md|markdown|csv|json|js|jsx|ts|tsx|py|sql|html|css|xml|yaml|yml|svg)$/i;
const IMAGE_MIME_BY_EXT: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
  avif: 'image/avif',
};

function makeAttachmentId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `att-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

function getExtension(filename: string): string {
  const dot = filename.lastIndexOf('.');
  return dot >= 0 ? filename.slice(dot + 1).toLowerCase() : '';
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error(`Could not read ${file.name}.`));
      }
    };
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

function readAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error(`Could not read ${file.name}.`));
      }
    };
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    reader.readAsText(file);
  });
}

function parseXmlSafely(xmlString: string): Document {
  const parser = new DOMParser();
  return parser.parseFromString(xmlString, 'application/xml');
}

function getElementsByLocalName(root: Document | Element, localName: string): Element[] {
  const out: Element[] = [];
  const list = root.getElementsByTagName('*');
  for (let i = 0; i < list.length; i += 1) {
    if (list[i].localName === localName) {
      out.push(list[i]);
    }
  }
  return out;
}

function extractParagraphText(paragraphEl: Element, textLocalName: string): string {
  const textEls = getElementsByLocalName(paragraphEl, textLocalName);
  let line = '';
  for (const el of textEls) {
    line += el.textContent ?? '';
  }
  return line.replace(/\s+/g, ' ').trim();
}

function extractTableMarkdown(tableEl: Element, rowName: string, cellName: string, pName: string, tName: string): string {
  const rows: string[][] = [];
  const trEls = getElementsByLocalName(tableEl, rowName);
  for (const tr of trEls) {
    const cells: string[] = [];
    for (let i = 0; i < tr.children.length; i += 1) {
      const child = tr.children[i];
      if (child.localName !== cellName) continue;
      const pEls = getElementsByLocalName(child, pName);
      const cellText = pEls
        .map((p) => extractParagraphText(p, tName))
        .filter(Boolean)
        .join(' / ');
      cells.push(cellText.replace(/\|/g, '\\|'));
    }
    if (cells.length > 0 && cells.some((c) => c.length > 0)) {
      rows.push(cells);
    }
  }
  if (rows.length === 0) return '';
  const colCount = Math.max(...rows.map((r) => r.length));
  const normalize = (r: string[]) => Array.from({ length: colCount }, (_, i) => r[i] ?? '').join(' | ');
  const header = `| ${normalize(rows[0])} |`;
  const sep = `| ${Array.from({ length: colCount }, () => '---').join(' | ')} |`;
  const body = rows.slice(1).map((r) => `| ${normalize(r)} |`);
  return [header, sep, ...body].join('\n');
}

async function extractPptx(file: File): Promise<ProcessedAttachment> {
  if (file.size > MAX_OFFICE_BYTES) {
    throw new Error(`${file.name} is larger than 20 MB. Please export a smaller deck or PDF.`);
  }
  const buffer = await file.arrayBuffer();
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new Error(`Could not open ${file.name}. Make sure it is a valid, unprotected .pptx file.`);
  }

  const slidePaths = Object.keys(zip.files)
    .filter((p) => /^ppt\/slides\/slide\d+\.xml$/i.test(p))
    .sort((a, b) => {
      const na = Number(a.match(/slide(\d+)\.xml$/i)?.[1] ?? 0);
      const nb = Number(b.match(/slide(\d+)\.xml$/i)?.[1] ?? 0);
      return na - nb;
    });

  if (slidePaths.length === 0) {
    throw new Error(`No slides were found inside ${file.name}.`);
  }

  const sections: string[] = [];
  for (const slidePath of slidePaths) {
    const slideNum = slidePath.match(/slide(\d+)\.xml$/i)?.[1] ?? '?';
    const xmlStr = await zip.file(slidePath)?.async('string');
    if (!xmlStr) continue;
    const doc = parseXmlSafely(xmlStr);

    const lines: string[] = [];
    // Extract paragraphs outside tables first to avoid duplicate text
    const pEls = getElementsByLocalName(doc, 'p');
    for (const p of pEls) {
      let insideTable = false;
      let parent = p.parentElement;
      while (parent) {
        if (parent.localName === 'tbl') {
          insideTable = true;
          break;
        }
        parent = parent.parentElement;
      }
      if (insideTable) continue;
      const text = extractParagraphText(p, 't');
      if (text) lines.push(text);
    }

    // Extract tables cleanly as Markdown
    const tblEls = getElementsByLocalName(doc, 'tbl');
    for (const tbl of tblEls) {
      const mdTable = extractTableMarkdown(tbl, 'tr', 'tc', 'p', 't');
      if (mdTable) lines.push(mdTable);
    }

    // Extract speaker notes if present
    const notesPath = `ppt/notesSlides/notesSlide${slideNum}.xml`;
    let notesText = '';
    const notesFile = zip.file(notesPath);
    if (notesFile) {
      const notesXml = await notesFile.async('string');
      const notesDoc = parseXmlSafely(notesXml);
      const noteLines = getElementsByLocalName(notesDoc, 'p')
        .map((p) => extractParagraphText(p, 't'))
        .filter((t) => t && !/^\d+$/.test(t));
      if (noteLines.length > 0) {
        notesText = noteLines.join('\n');
      }
    }

    if (lines.length > 0 || notesText) {
      const slideBlock = [`### Slide ${slideNum}`];
      if (lines.length > 0) slideBlock.push(lines.join('\n'));
      if (notesText) slideBlock.push(`Speaker notes: ${notesText}`);
      sections.push(slideBlock.join('\n'));
    }
  }

  const combined = sections.join('\n\n').trim();
  if (!combined) {
    throw new Error(
      `${file.name} appears to contain only images or no selectable text. Export it as PDF so the assistant can read every slide visually.`,
    );
  }

  return {
    id: makeAttachmentId(),
    name: file.name,
    displayKind: 'pptx',
    detail: `${slidePaths.length} ${slidePaths.length === 1 ? 'slide' : 'slides'}`,
    textContext: `[PowerPoint File: ${file.name} (${slidePaths.length} slides)]\n${combined.slice(
      0,
      MAX_EXTRACTED_CHARS_PER_FILE,
    )}`,
  };
}

async function extractDocx(file: File): Promise<ProcessedAttachment> {
  if (file.size > MAX_OFFICE_BYTES) {
    throw new Error(`${file.name} is larger than 20 MB. Please attach a smaller document or PDF.`);
  }
  const buffer = await file.arrayBuffer();
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new Error(`Could not open ${file.name}. Make sure it is a valid, unprotected .docx file.`);
  }

  const docFile = zip.file('word/document.xml');
  if (!docFile) {
    throw new Error(`Could not find document content inside ${file.name}.`);
  }
  const doc = parseXmlSafely(await docFile.async('string'));
  const parts: string[] = [];

  const body = getElementsByLocalName(doc, 'body')[0];
  if (body) {
    for (let i = 0; i < body.children.length; i += 1) {
      const el = body.children[i];
      if (el.localName === 'p') {
        const text = extractParagraphText(el, 't');
        if (text) parts.push(text);
      } else if (el.localName === 'tbl') {
        const mdTable = extractTableMarkdown(el, 'tr', 'tc', 'p', 't');
        if (mdTable) parts.push(mdTable);
      }
    }
  }

  const combined = parts.join('\n\n').trim();
  if (!combined) {
    throw new Error(`${file.name} appears to contain no readable text.`);
  }

  const wordCount = combined.split(/\s+/).filter(Boolean).length;
  return {
    id: makeAttachmentId(),
    name: file.name,
    displayKind: 'docx',
    detail: wordCount >= 1000 ? `${(wordCount / 1000).toFixed(1)}k words` : `${wordCount} words`,
    textContext: `[Word Document: ${file.name}]\n${combined.slice(0, MAX_EXTRACTED_CHARS_PER_FILE)}`,
  };
}

function colLettersToIndex(ref: string): number {
  const letters = ref.replace(/[^A-Za-z]/g, '').toUpperCase();
  let idx = 0;
  for (let i = 0; i < letters.length; i += 1) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, idx - 1);
}

async function extractXlsx(file: File): Promise<ProcessedAttachment> {
  if (file.size > MAX_OFFICE_BYTES) {
    throw new Error(`${file.name} is larger than 20 MB. Please attach a smaller spreadsheet or CSV.`);
  }
  const buffer = await file.arrayBuffer();
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new Error(`Could not open ${file.name}. Make sure it is a valid, unprotected .xlsx file.`);
  }

  const sharedStrings: string[] = [];
  const ssFile = zip.file('xl/sharedStrings.xml');
  if (ssFile) {
    const ssDoc = parseXmlSafely(await ssFile.async('string'));
    for (const si of getElementsByLocalName(ssDoc, 'si')) {
      sharedStrings.push(getElementsByLocalName(si, 't').map((t) => t.textContent ?? '').join(''));
    }
  }

  const sheetPaths = Object.keys(zip.files)
    .filter((p) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(p))
    .sort((a, b) => {
      const na = Number(a.match(/sheet(\d+)\.xml$/i)?.[1] ?? 0);
      const nb = Number(b.match(/sheet(\d+)\.xml$/i)?.[1] ?? 0);
      return na - nb;
    })
    .slice(0, 6);

  if (sheetPaths.length === 0) {
    throw new Error(`No worksheets were found inside ${file.name}.`);
  }

  const sections: string[] = [];
  for (const sheetPath of sheetPaths) {
    const sheetNum = sheetPath.match(/sheet(\d+)\.xml$/i)?.[1] ?? '?';
    const xmlStr = await zip.file(sheetPath)?.async('string');
    if (!xmlStr) continue;
    const sheetDoc = parseXmlSafely(xmlStr);
    const rowEls = getElementsByLocalName(sheetDoc, 'row').slice(0, 150);
    const csvRows: string[] = [];
    for (const row of rowEls) {
      const values: string[] = [];
      for (const cell of getElementsByLocalName(row, 'c')) {
        const ref = cell.getAttribute('r') ?? '';
        const colIdx = ref ? colLettersToIndex(ref) : values.length;
        const type = cell.getAttribute('t');
        let val = '';
        if (type === 'inlineStr') {
          val = getElementsByLocalName(cell, 't').map((t) => t.textContent ?? '').join('');
        } else {
          const vEl = getElementsByLocalName(cell, 'v')[0];
          const raw = vEl?.textContent ?? '';
          val = type === 's' ? sharedStrings[Number(raw)] ?? raw : raw;
        }
        values[colIdx] = val.replace(/\s+/g, ' ').trim();
      }
      if (values.some((v) => v && v.length > 0)) {
        csvRows.push(values.map((v) => v ?? '').join(' | '));
      }
    }
    if (csvRows.length > 0) {
      sections.push(`### Sheet ${sheetNum}\n${csvRows.join('\n')}`);
    }
  }

  const combined = sections.join('\n\n').trim();
  if (!combined) {
    throw new Error(`${file.name} appears to be empty.`);
  }

  return {
    id: makeAttachmentId(),
    name: file.name,
    displayKind: 'xlsx',
    detail: `${sheetPaths.length} ${sheetPaths.length === 1 ? 'sheet' : 'sheets'}`,
    textContext: `[Excel Spreadsheet: ${file.name}]\n${combined.slice(0, MAX_EXTRACTED_CHARS_PER_FILE)}`,
  };
}

export async function processAssistantFile(file: File): Promise<ProcessedAttachment> {
  const ext = getExtension(file.name);

  if (ext === 'ppt') {
    throw new Error(
      `Older binary .ppt files aren't supported directly. Save "${file.name}" as .pptx or export it as PDF and attach it again.`,
    );
  }
  if (ext === 'doc') {
    throw new Error(
      `Older binary .doc files aren't supported directly. Save "${file.name}" as .docx or export it as PDF and attach it again.`,
    );
  }
  if (ext === 'xls') {
    throw new Error(
      `Older binary .xls files aren't supported directly. Save "${file.name}" as .xlsx or CSV and attach it again.`,
    );
  }

  if (ext === 'pdf' || file.type === 'application/pdf') {
    if (file.size > MAX_PDF_BYTES) {
      throw new Error(`${file.name} exceeds the 8 MB PDF limit. Try compressing or splitting it.`);
    }
    const dataUrl = await readAsDataUrl(file);
    const commaIdx = dataUrl.indexOf(',');
    const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : '';
    if (!base64) {
      throw new Error(`Could not encode ${file.name}.`);
    }
    return {
      id: makeAttachmentId(),
      name: file.name,
      displayKind: 'pdf',
      detail: formatFileSize(file.size),
      inline: {
        name: file.name,
        mimeType: 'application/pdf',
        kind: 'document',
        base64,
      },
    };
  }

  if (ext === 'pptx') {
    return extractPptx(file);
  }

  if (ext === 'docx') {
    return extractDocx(file);
  }

  if (ext === 'xlsx') {
    return extractXlsx(file);
  }

  const imageMime = IMAGE_MIME_BY_EXT[ext] ?? (file.type.startsWith('image/') && ext !== 'svg' ? file.type : '');
  if (
    imageMime &&
    ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/bmp', 'image/avif'].includes(
      imageMime,
    )
  ) {
    if (file.size > MAX_IMAGE_BYTES) {
      throw new Error(`${file.name} exceeds the 6 MB image limit.`);
    }
    let dataUrl = await readAsDataUrl(file);
    let finalMime = imageMime;
    // Normalize BMP/AVIF to PNG via canvas so Gemini Vision always accepts it cleanly
    if (imageMime === 'image/bmp' || imageMime === 'image/avif') {
      try {
        dataUrl = await new Promise<string>((resolve, reject) => {
          const img = new Image();
          img.onload = () => {
            const canvas = document.createElement('canvas');
            canvas.width = img.naturalWidth || img.width;
            canvas.height = img.naturalHeight || img.height;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              reject(new Error('Canvas unavailable'));
              return;
            }
            ctx.drawImage(img, 0, 0);
            resolve(canvas.toDataURL('image/png'));
          };
          img.onerror = () => reject(new Error('Could not decode image'));
          img.src = dataUrl;
        });
        finalMime = 'image/png';
      } catch {
        throw new Error(`Could not convert ${file.name}. Save it as PNG or JPEG and try again.`);
      }
    }
    const commaIdx = dataUrl.indexOf(',');
    const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : '';
    if (!base64) {
      throw new Error(`Could not read ${file.name}.`);
    }
    return {
      id: makeAttachmentId(),
      name: file.name,
      displayKind: 'image',
      detail: formatFileSize(file.size),
      previewUrl: dataUrl,
      inline: {
        name: file.name,
        mimeType: finalMime,
        kind: 'image',
        base64,
      },
    };
  }

  if (TEXT_EXT_RE.test(file.name) || file.type.startsWith('text/')) {
    if (file.size > MAX_TEXT_BYTES) {
      throw new Error(`${file.name} exceeds the 500 KB text file limit.`);
    }
    const text = await readAsText(file);
    if (!text.trim()) {
      throw new Error(`${file.name} appears to be empty.`);
    }
    return {
      id: makeAttachmentId(),
      name: file.name,
      displayKind: 'text',
      detail: formatFileSize(file.size),
      textContext: `[Attached File: ${file.name}]\n${text.slice(0, MAX_EXTRACTED_CHARS_PER_FILE)}`,
    };
  }

  throw new Error(
    `Unsupported file type "${file.name}". You can send PDF, PPTX, DOCX, XLSX, images, or text/code files.`,
  );
}
