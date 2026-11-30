import JSZip from 'jszip';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { ExtractedSection, SupportedStudyFileKind } from '../types/reviewer';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export const MAX_STUDY_FILE_BYTES = 20 * 1024 * 1024; // 20 MB per file
export const MAX_STUDY_SESSION_TOTAL_BYTES = 45 * 1024 * 1024; // 45 MB combined
export const MAX_STUDY_FILES_COUNT = 6;
export const MAX_EXTRACTED_CHARS_PER_FILE = 65_000;

export const REVIEWER_FILE_ACCEPT =
  '.pdf,.doc,.docx,.ppt,.pptx,.txt,.png,.jpg,.jpeg,.webp,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,text/plain,image/png,image/jpeg,image/webp';

const EXTENSION_KIND_MAP: Record<string, SupportedStudyFileKind> = {
  pdf: 'pdf',
  docx: 'docx',
  doc: 'doc',
  pptx: 'pptx',
  ppt: 'ppt',
  txt: 'txt',
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  webp: 'image',
};

const MIME_KIND_MAP: Record<string, SupportedStudyFileKind> = {
  'application/pdf': 'pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
  'application/vnd.ms-powerpoint': 'ppt',
  'text/plain': 'txt',
  'image/png': 'image',
  'image/jpeg': 'image',
  'image/webp': 'image',
};

export interface ExtractedDocumentResult {
  fileType: SupportedStudyFileKind;
  mimeType: string;
  extractedText: string;
  sections: ExtractedSection[];
  structureLabel: string;
  needsVisionOcr: boolean;
  pageOrSlideCount: number;
}

export function formatStudyFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function detectStudyFileKind(file: File): SupportedStudyFileKind | null {
  const ext = file.name.split('.').pop()?.toLowerCase().trim() ?? '';
  if (ext && EXTENSION_KIND_MAP[ext]) {
    return EXTENSION_KIND_MAP[ext];
  }
  const mime = (file.type || '').toLowerCase().trim();
  if (mime && MIME_KIND_MAP[mime]) {
    return MIME_KIND_MAP[mime];
  }
  return null;
}

export function resolveNormalizedMimeType(file: File, kind: SupportedStudyFileKind): string {
  if (file.type && file.type.trim()) {
    return file.type.trim();
  }
  switch (kind) {
    case 'pdf':
      return 'application/pdf';
    case 'docx':
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    case 'doc':
      return 'application/msword';
    case 'pptx':
      return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
    case 'ppt':
      return 'application/vnd.ms-powerpoint';
    case 'txt':
      return 'text/plain';
    case 'image': {
      const ext = file.name.split('.').pop()?.toLowerCase();
      if (ext === 'png') return 'image/png';
      if (ext === 'webp') return 'image/webp';
      return 'image/jpeg';
    }
  }
}

function getElementsByLocalName(root: Document | Element, localName: string): Element[] {
  const results: Element[] = [];
  const walk = (node: Node) => {
    if (node.nodeType === 1) {
      const el = node as Element;
      const elLocal = el.localName || el.tagName.split(':').pop() || '';
      if (elLocal === localName) {
        results.push(el);
      }
      for (let i = 0; i < el.childNodes.length; i += 1) {
        walk(el.childNodes[i]);
      }
    }
  };
  const rootEl = (root as Document).documentElement ?? (root as Element);
  if (rootEl) walk(rootEl);
  return results;
}

function parseXmlDocument(xmlString: string): Document | null {
  if (typeof DOMParser === 'undefined') return null;
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlString, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length > 0) {
      return null;
    }
    return doc;
  } catch {
    return null;
  }
}

function countWords(text: string): number {
  const matches = text.trim().match(/\S+/g);
  return matches ? matches.length : 0;
}

function clampExtractedText(text: string): string {
  const normalized = text
    .replace(/\u0000/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (normalized.length <= MAX_EXTRACTED_CHARS_PER_FILE) {
    return normalized;
  }
  return `${normalized.slice(0, MAX_EXTRACTED_CHARS_PER_FILE)}\n\n[Truncated due to length limit]`;
}

export async function extractDocxFromBuffer(
  arrayBuffer: ArrayBuffer,
): Promise<ExtractedDocumentResult> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(arrayBuffer);
  } catch {
    throw new Error('Could not open this Word (.docx) file. It may be corrupted or encrypted.');
  }

  const docEntry = zip.file('word/document.xml');
  if (!docEntry) {
    throw new Error('This .docx file is missing document content (word/document.xml).');
  }

  const xmlText = await docEntry.async('string');
  const xmlDoc = parseXmlDocument(xmlText);
  if (!xmlDoc) {
    throw new Error('Failed to parse the Word XML structure.');
  }

  const body = getElementsByLocalName(xmlDoc, 'body')[0] ?? xmlDoc.documentElement;
  const outputLines: string[] = [];
  const sections: ExtractedSection[] = [];
  let currentSectionTitle = 'Document Overview';
  let currentBuffer: string[] = [];

  const flushSection = () => {
    const joined = currentBuffer.join('\n').trim();
    if (!joined) return;
    sections.push({
      index: sections.length + 1,
      label: currentSectionTitle,
      title: currentSectionTitle,
      text: joined,
    });
    currentBuffer = [];
  };

  for (let i = 0; i < body.childNodes.length; i += 1) {
    const child = body.childNodes[i];
    if (child.nodeType !== 1) continue;
    const el = child as Element;
    const localName = el.localName || el.tagName.split(':').pop() || '';

    if (localName === 'p') {
      const pStyle = getElementsByLocalName(el, 'pStyle')[0];
      const styleVal =
        pStyle?.getAttribute('w:val') || pStyle?.getAttribute('val') || '';
      const isHeading = /^(heading|title|subtitle)/i.test(styleVal);
      const isList = getElementsByLocalName(el, 'numPr').length > 0;

      const textParts: string[] = [];
      for (const runText of getElementsByLocalName(el, 't')) {
        if (runText.textContent) textParts.push(runText.textContent);
      }
      const line = textParts.join('').replace(/\s+/g, ' ').trim();
      if (!line) continue;

      if (isHeading) {
        flushSection();
        currentSectionTitle = line;
        outputLines.push(`\n## ${line}`);
      } else if (isList) {
        outputLines.push(`- ${line}`);
        currentBuffer.push(`- ${line}`);
      } else {
        outputLines.push(line);
        currentBuffer.push(line);
      }
    } else if (localName === 'tbl') {
      const tableRows: string[][] = [];
      for (const tr of getElementsByLocalName(el, 'tr')) {
        const rowCells: string[] = [];
        for (const tc of getElementsByLocalName(tr, 'tc')) {
          const cellTexts = getElementsByLocalName(tc, 't')
            .map((t) => t.textContent ?? '')
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim();
          rowCells.push(cellTexts);
        }
        if (rowCells.some((c) => c.length > 0)) {
          tableRows.push(rowCells);
        }
      }
      if (tableRows.length > 0) {
        const tableStr = tableRows.map((r) => `| ${r.join(' | ')} |`).join('\n');
        outputLines.push(`\n[Table]\n${tableStr}`);
        currentBuffer.push(`[Table]\n${tableStr}`);
      }
    }
  }

  flushSection();

  const fullText = clampExtractedText(outputLines.join('\n'));
  if (!fullText) {
    throw new Error('This Word document appears to contain no readable text.');
  }

  const words = countWords(fullText);
  return {
    fileType: 'docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    extractedText: fullText,
    sections,
    structureLabel: `${Math.max(1, sections.length)} section${sections.length === 1 ? '' : 's'} · ${words.toLocaleString()} words`,
    needsVisionOcr: false,
    pageOrSlideCount: Math.max(1, sections.length),
  };
}

export async function extractPptxFromBuffer(
  arrayBuffer: ArrayBuffer,
): Promise<ExtractedDocumentResult> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(arrayBuffer);
  } catch {
    throw new Error('Could not open this PowerPoint (.pptx) file. It may be corrupted or encrypted.');
  }

  const slidePaths = Object.keys(zip.files)
    .map((path) => {
      const match = path.match(/^ppt\/slides\/slide(\d+)\.xml$/i);
      return match ? { path, num: Number(match[1]) } : null;
    })
    .filter((entry): entry is { path: string; num: number } => Boolean(entry))
    .sort((a, b) => a.num - b.num);

  if (slidePaths.length === 0) {
    throw new Error('No slides were found inside this PowerPoint (.pptx) file.');
  }

  const sections: ExtractedSection[] = [];
  const allSlideBlocks: string[] = [];

  for (const slideEntry of slidePaths) {
    const fileObj = zip.file(slideEntry.path);
    if (!fileObj) continue;
    const xmlString = await fileObj.async('string');
    const xmlDoc = parseXmlDocument(xmlString);
    if (!xmlDoc) continue;

    const slideParagraphs: string[] = [];
    for (const p of getElementsByLocalName(xmlDoc, 'p')) {
      const line = getElementsByLocalName(p, 't')
        .map((t) => t.textContent ?? '')
        .join('')
        .replace(/\s+/g, ' ')
        .trim();
      if (line) {
        slideParagraphs.push(line);
      }
    }

    // Check matching speaker notes if present by same slide index
    let speakerNotesText = '';
    const noteEntry = zip.file(`ppt/notesSlides/notesSlide${slideEntry.num}.xml`);
    if (noteEntry) {
      try {
        const noteXml = await noteEntry.async('string');
        const noteDoc = parseXmlDocument(noteXml);
        if (noteDoc) {
          const noteLines = getElementsByLocalName(noteDoc, 'p')
            .map((p) =>
              getElementsByLocalName(p, 't')
                .map((t) => t.textContent ?? '')
                .join('')
                .replace(/\s+/g, ' ')
                .trim(),
            )
            .filter((line) => line && !/^\d+$/.test(line));
          if (noteLines.length > 0) {
            speakerNotesText = noteLines.join(' ');
          }
        }
      } catch {
        // Ignore optional speaker notes parse errors
      }
    }

    const slideTitle = slideParagraphs[0] || `Slide ${slideEntry.num}`;
    const bodyText = [
      ...slideParagraphs,
      speakerNotesText ? `Speaker Notes: ${speakerNotesText}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    sections.push({
      index: slideEntry.num,
      label: `Slide ${slideEntry.num}`,
      title: slideTitle,
      text: bodyText,
    });

    allSlideBlocks.push(
      `[Slide ${slideEntry.num}${slideParagraphs[0] ? `: ${slideParagraphs[0]}` : ''}]\n${bodyText || '(Visual/blank slide)'}`,
    );
  }

  const fullText = clampExtractedText(allSlideBlocks.join('\n\n'));
  const words = countWords(fullText);

  if (words < 5) {
    throw new Error(
      'This PowerPoint contains very little readable slide text (it may contain only embedded images). Try exporting it as PDF so visual OCR can read the slides.',
    );
  }

  return {
    fileType: 'pptx',
    mimeType:
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    extractedText: fullText,
    sections,
    structureLabel: `${slidePaths.length} slide${slidePaths.length === 1 ? '' : 's'} · ${words.toLocaleString()} words`,
    needsVisionOcr: false,
    pageOrSlideCount: slidePaths.length,
  };
}

async function extractPdfFromBuffer(
  arrayBuffer: ArrayBuffer,
  onProgress?: (pct: number) => void,
): Promise<ExtractedDocumentResult> {
  let pdfDoc: pdfjsLib.PDFDocumentProxy;
  try {
    const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });
    pdfDoc = await loadingTask.promise;
  } catch {
    throw new Error('Could not read this PDF file. It may be password-protected or corrupted.');
  }

  const numPages = pdfDoc.numPages;
  const maxPagesToParse = Math.min(numPages, 80);
  const sections: ExtractedSection[] = [];
  const pageBlocks: string[] = [];

  let totalAlnumChars = 0;

  for (let pageNum = 1; pageNum <= maxPagesToParse; pageNum += 1) {
    const page = await pdfDoc.getPage(pageNum);
    const content = await page.getTextContent();
    let pageText = '';
    let lastY: number | null = null;

    for (const item of content.items) {
      if (!('str' in item)) continue;
      const textItem = item as { str: string; hasEOL?: boolean; transform?: number[] };
      const y = Array.isArray(textItem.transform) ? textItem.transform[5] : null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
        pageText += '\n';
      }
      pageText += textItem.str;
      if (textItem.hasEOL) {
        pageText += '\n';
      } else if (!textItem.str.endsWith(' ')) {
        pageText += ' ';
      }
      lastY = y;
    }

    const cleanedPage = pageText.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
    const alnumCount = (cleanedPage.match(/[a-zA-Z0-9\u00C0-\u024F]/g) ?? []).length;
    totalAlnumChars += alnumCount;

    sections.push({
      index: pageNum,
      label: `Page ${pageNum}`,
      title: `Page ${pageNum}`,
      text: cleanedPage,
    });

    if (cleanedPage) {
      pageBlocks.push(`[Page ${pageNum}]\n${cleanedPage}`);
    }

    onProgress?.(Math.round((pageNum / maxPagesToParse) * 90));
  }

  const fullText = clampExtractedText(pageBlocks.join('\n\n'));
  const avgCharsPerPage = numPages > 0 ? totalAlnumChars / Math.min(numPages, maxPagesToParse) : 0;
  const needsVisionOcr = totalAlnumChars < 80 || avgCharsPerPage < 45;
  const words = countWords(fullText);

  return {
    fileType: 'pdf',
    mimeType: 'application/pdf',
    extractedText: fullText,
    sections,
    structureLabel: needsVisionOcr
      ? `${numPages} page${numPages === 1 ? '' : 's'} · Visual/scanned PDF (AI OCR enabled)`
      : `${numPages} page${numPages === 1 ? '' : 's'} · ${words.toLocaleString()} words`,
    needsVisionOcr,
    pageOrSlideCount: numPages,
  };
}

function extractLegacyBinaryReadableText(arrayBuffer: ArrayBuffer, kind: 'doc' | 'ppt'): ExtractedDocumentResult {
  const bytes = new Uint8Array(arrayBuffer);
  // Look for UTF-16LE and ASCII text runs in legacy OLE2 files
  const asciiDecoder = new TextDecoder('latin1');
  const rawAscii = asciiDecoder.decode(bytes);
  const asciiRuns = rawAscii.match(/[A-Za-z0-9.,;:!?'"()\-/\n ]{16,}/g) ?? [];

  const utf16Runs: string[] = [];
  let current = '';
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    const code = bytes[i] | (bytes[i + 1] << 8);
    if ((code >= 32 && code <= 126) || code === 10 || code === 13) {
      current += String.fromCharCode(code);
    } else {
      if (current.trim().length >= 16) {
        utf16Runs.push(current.trim());
      }
      current = '';
    }
  }
  if (current.trim().length >= 16) utf16Runs.push(current.trim());

  const noisePattern = /(Microsoft|Times New Roman|Calibri|Arial|Root Entry|WordDocument|PowerPoint Document|SummaryInformation|DocumentSummaryInformation|Normal\.dotm)/i;
  const combined = [...utf16Runs, ...asciiRuns]
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line.length >= 18 && !noisePattern.test(line) && /[a-zA-Z]{3,}/.test(line));

  const deduped = Array.from(new Set(combined));
  const fullText = clampExtractedText(deduped.join('\n'));
  const words = countWords(fullText);

  if (words < 20) {
    const friendlyTarget = kind === 'doc' ? '.docx or .pdf' : '.pptx or .pdf';
    throw new Error(
      `This legacy .${kind} binary file could not be reliably extracted. Please re-save it as ${friendlyTarget} and upload again.`,
    );
  }

  return {
    fileType: kind,
    mimeType: kind === 'doc' ? 'application/msword' : 'application/vnd.ms-powerpoint',
    extractedText: fullText,
    sections: [
      {
        index: 1,
        label: 'Extracted Legacy Document',
        text: fullText,
      },
    ],
    structureLabel: `Legacy .${kind} · ${words.toLocaleString()} words extracted`,
    needsVisionOcr: false,
    pageOrSlideCount: 1,
  };
}

function validateImageBlob(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      if (img.naturalWidth === 0 || img.naturalHeight === 0) {
        URL.revokeObjectURL(url);
        reject(new Error(`Image "${file.name}" appears to be empty or corrupted.`));
        return;
      }
      resolve(url);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Could not decode image "${file.name}". Please upload a valid PNG, JPG, or WEBP file.`));
    };
    img.src = url;
  });
}

export async function extractStudyFileContent(
  file: File,
  onProgress?: (pct: number) => void,
): Promise<ExtractedDocumentResult & { previewUrl?: string }> {
  if (!file || file.size <= 0) {
    throw new Error(`"${file?.name || 'File'}" is empty (0 bytes).`);
  }

  if (file.size > MAX_STUDY_FILE_BYTES) {
    throw new Error(
      `"${file.name}" is ${formatStudyFileSize(file.size)}, which exceeds the 20 MB per-file limit.`,
    );
  }

  const kind = detectStudyFileKind(file);
  if (!kind) {
    throw new Error(
      `"${file.name}" is not a supported study file. Supported types: PDF, Word (.doc/.docx), PowerPoint (.ppt/.pptx), Text (.txt), and Images (.png/.jpg/.jpeg/.webp).`,
    );
  }

  const mimeType = resolveNormalizedMimeType(file, kind);
  onProgress?.(10);

  if (kind === 'image') {
    const previewUrl = await validateImageBlob(file);
    onProgress?.(100);
    return {
      fileType: 'image',
      mimeType,
      previewUrl,
      extractedText: '',
      sections: [
        {
          index: 1,
          label: `Image: ${file.name}`,
          title: file.name,
          text: '[Image study material queued for AI OCR / Vision reading]',
        },
      ],
      structureLabel: `Image (${formatStudyFileSize(file.size)}) · AI Vision OCR`,
      needsVisionOcr: true,
      pageOrSlideCount: 1,
    };
  }

  if (kind === 'txt') {
    const raw = await file.text();
    const fullText = clampExtractedText(raw);
    if (!fullText) {
      throw new Error(`"${file.name}" contains no readable text.`);
    }
    const paragraphs = fullText.split(/\n{2,}/).filter((p) => p.trim().length > 0);
    onProgress?.(100);
    return {
      fileType: 'txt',
      mimeType,
      extractedText: fullText,
      sections: paragraphs.slice(0, 30).map((p, idx) => ({
        index: idx + 1,
        label: `Section ${idx + 1}`,
        text: p.trim(),
      })),
      structureLabel: `Text · ${countWords(fullText).toLocaleString()} words`,
      needsVisionOcr: false,
      pageOrSlideCount: 1,
    };
  }

  const arrayBuffer = await file.arrayBuffer();
  onProgress?.(35);

  if (kind === 'docx') {
    const result = await extractDocxFromBuffer(arrayBuffer);
    onProgress?.(100);
    return result;
  }

  if (kind === 'pptx') {
    const result = await extractPptxFromBuffer(arrayBuffer);
    onProgress?.(100);
    return result;
  }

  if (kind === 'pdf') {
    const result = await extractPdfFromBuffer(arrayBuffer, onProgress);
    onProgress?.(100);
    return result;
  }

  if (kind === 'doc' || kind === 'ppt') {
    const result = extractLegacyBinaryReadableText(arrayBuffer, kind);
    onProgress?.(100);
    return result;
  }

  throw new Error(`Unsupported file format for "${file.name}".`);
}
