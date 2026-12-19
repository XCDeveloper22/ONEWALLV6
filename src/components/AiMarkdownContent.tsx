import { Check, Copy } from 'lucide-react';
import { type ReactNode, useState } from 'react';

function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="my-4 rounded-2xl border border-black/[0.08] dark:border-white/[0.10] bg-[#18181B] text-zinc-100 overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-4 py-2 border-b border-white/[0.08] bg-[#202024] text-[12px] text-zinc-300">
        <span className="font-mono lowercase truncate">{language || 'text'}</span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-1.5 text-[12px] font-medium text-zinc-300 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          aria-label="Copy code"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              <span className="text-emerald-400">Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Copy code</span>
            </>
          )}
        </button>
      </div>
      <pre className="p-4 overflow-x-auto text-[13.5px] leading-[1.6] font-mono">
        <code>{code}</code>
      </pre>
    </div>
  );
}

const INLINE_TOKEN_RE =
  /(`[^`]+`|\*\*[^*]+\*\*|~~[^~]+~~|\*[^*\n]+\*|\[[^\]]+\]\((https?:\/\/[^\s)]+)\))/g;

function renderInlineMarkdown(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let tokenIdx = 0;
  INLINE_TOKEN_RE.lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = INLINE_TOKEN_RE.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    const key = `${keyPrefix}-${tokenIdx++}`;

    if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={key}
          className="px-1.5 py-0.5 rounded-md bg-black/[0.06] dark:bg-white/[0.11] font-mono text-[0.87em] text-[#881337] dark:text-rose-200 break-words"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={key} className="font-semibold text-[#181014] dark:text-zinc-50">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith('~~') && token.endsWith('~~')) {
      nodes.push(
        <del key={key} className="line-through text-[#6B5058] dark:text-zinc-400">
          {token.slice(2, -2)}
        </del>,
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(
        <em key={key} className="italic">
          {token.slice(1, -1)}
        </em>,
      );
    } else if (token.startsWith('[') && match[2]) {
      const linkMatch = token.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
      if (linkMatch && isSafeHttpUrl(linkMatch[2])) {
        nodes.push(
          <a
            key={key}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#881337] dark:text-rose-300 underline decoration-[#881337]/35 hover:decoration-[#881337] underline-offset-2 break-words"
          >
            {linkMatch[1]}
          </a>,
        );
      } else {
        nodes.push(token);
      }
    } else {
      nodes.push(token);
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

function splitTableRow(raw: string): string[] {
  const trimmed = raw.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

function isTableSeparatorRow(raw: string): boolean {
  const cells = splitTableRow(raw);
  return cells.length > 0 && cells.every((c) => /^:?-{3,}:?$/.test(c));
}

function getColumnAlign(sepCell: string): 'left' | 'center' | 'right' {
  const trimmed = sepCell.trim();
  if (trimmed.startsWith(':') && trimmed.endsWith(':')) return 'center';
  if (trimmed.endsWith(':')) return 'right';
  return 'left';
}

interface AiMarkdownContentProps {
  content: string;
  isStreaming?: boolean;
}

export function AiMarkdownContent({ content, isStreaming = false }: AiMarkdownContentProps) {
  const blocks: ReactNode[] = [];
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block (also gracefully renders unclosed block while streaming)
    const fenceMatch = line.match(/^```([a-zA-Z0-9_+-]*)\s*$/);
    if (fenceMatch) {
      const language = fenceMatch[1] || '';
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !/^```\s*$/.test(lines[i])) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push(<CodeBlock key={`b-${blockKey++}`} language={language} code={codeLines.join('\n')} />);
      continue;
    }

    // Blank line
    if (!line.trim()) {
      i += 1;
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})\s*$/.test(line.trim())) {
      blocks.push(
        <hr
          key={`b-${blockKey++}`}
          className="my-5 border-t border-black/[0.08] dark:border-white/[0.10]"
        />,
      );
      i += 1;
      continue;
    }

    // Markdown table: header row + separator row + 0+ body rows
    if (
      line.includes('|') &&
      i + 1 < lines.length &&
      lines[i + 1].includes('|') &&
      isTableSeparatorRow(lines[i + 1])
    ) {
      const headers = splitTableRow(line);
      const alignments = splitTableRow(lines[i + 1]).map(getColumnAlign);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        rows.push(splitTableRow(lines[i]));
        i += 1;
      }
      const keyBase = `tbl-${blockKey++}`;
      blocks.push(
        <div
          key={keyBase}
          className="my-4 w-full overflow-x-auto rounded-xl border border-black/[0.08] dark:border-white/[0.10]"
        >
          <table className="w-full border-collapse text-left text-[13.5px]">
            <thead className="bg-black/[0.03] dark:bg-white/[0.05]">
              <tr>
                {headers.map((h, ci) => {
                  const align = alignments[ci] ?? 'left';
                  return (
                    <th
                      key={`${keyBase}-h-${ci}`}
                      className={`px-3.5 py-2.5 font-semibold text-[#181014] dark:text-zinc-100 border-b border-black/[0.08] dark:border-white/[0.10] whitespace-nowrap ${
                        align === 'center' ? 'text-center' : align === 'right' ? 'text-right' : 'text-left'
                      }`}
                    >
                      {renderInlineMarkdown(h, `${keyBase}-hc-${ci}`)}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
              {rows.map((row, ri) => (
                <tr key={`${keyBase}-r-${ri}`} className="bg-white/60 dark:bg-transparent">
                  {headers.map((_, ci) => {
                    const align = alignments[ci] ?? 'left';
                    return (
                      <td
                        key={`${keyBase}-c-${ri}-${ci}`}
                        className={`px-3.5 py-2.5 text-[#2A1C21] dark:text-zinc-200 align-top leading-relaxed ${
                          align === 'center'
                            ? 'text-center'
                            : align === 'right'
                              ? 'text-right tabular-nums'
                              : 'text-left'
                        }`}
                      >
                        {renderInlineMarkdown(row[ci] ?? '', `${keyBase}-cc-${ri}-${ci}`)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // Heading
    const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2];
      const cls =
        level === 1
          ? 'text-[1.28rem] font-bold tracking-tight text-[#181014] dark:text-zinc-50 mt-5 mb-2 leading-snug'
          : level === 2
            ? 'text-[1.12rem] font-semibold tracking-tight text-[#181014] dark:text-zinc-50 mt-4 mb-1.5 leading-snug'
            : 'text-[1rem] font-semibold text-[#181014] dark:text-zinc-100 mt-3.5 mb-1 leading-snug';
      blocks.push(
        <p key={`b-${blockKey++}`} className={cls}>
          {renderInlineMarkdown(text, `h-${blockKey}`)}
        </p>,
      );
      i += 1;
      continue;
    }

    // Unordered list (supports indentation)
    if (/^\s*[-*•]\s+/.test(line)) {
      const items: Array<{ indent: number; text: string }> = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
        const leadingSpaces = lines[i].match(/^(\s*)/)?.[1].length ?? 0;
        items.push({
          indent: Math.min(2, Math.floor(leadingSpaces / 2)),
          text: lines[i].replace(/^\s*[-*•]\s+/, ''),
        });
        i += 1;
      }
      const ulKey = blockKey++;
      blocks.push(
        <ul
          key={`b-${ulKey}`}
          className="my-2.5 pl-5 space-y-1.5 list-disc marker:text-[#6B5058] dark:marker:text-zinc-400"
        >
          {items.map((item, idx) => (
            <li
              key={idx}
              className={`leading-[1.68] ${item.indent === 1 ? 'ml-5' : item.indent >= 2 ? 'ml-9' : ''}`}
            >
              {renderInlineMarkdown(item.text, `ul-${ulKey}-${idx}`)}
            </li>
          ))}
        </ul>,
      );
      continue;
    }

    // Ordered list
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: Array<{ indent: number; text: string }> = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        const leadingSpaces = lines[i].match(/^(\s*)/)?.[1].length ?? 0;
        items.push({
          indent: Math.min(2, Math.floor(leadingSpaces / 2)),
          text: lines[i].replace(/^\s*\d+[.)]\s+/, ''),
        });
        i += 1;
      }
      const olKey = blockKey++;
      blocks.push(
        <ol
          key={`b-${olKey}`}
          className="my-2.5 pl-5 space-y-1.5 list-decimal marker:text-[#5C434B] dark:marker:text-zinc-400 marker:font-medium tabular-nums"
        >
          {items.map((item, idx) => (
            <li
              key={idx}
              className={`leading-[1.68] pl-0.5 ${item.indent === 1 ? 'ml-5' : item.indent >= 2 ? 'ml-9' : ''}`}
            >
              {renderInlineMarkdown(item.text, `ol-${olKey}-${idx}`)}
            </li>
          ))}
        </ol>,
      );
      continue;
    }

    // Blockquote
    if (line.trimStart().startsWith('> ')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trimStart().startsWith('> ')) {
        quoteLines.push(lines[i].trimStart().slice(2));
        i += 1;
      }
      const bqKey = blockKey++;
      blocks.push(
        <blockquote
          key={`b-${bqKey}`}
          className="my-3 px-4 py-2.5 rounded-xl bg-black/[0.03] dark:bg-white/[0.04] border border-black/[0.06] dark:border-white/[0.08] text-[#4A353C] dark:text-zinc-300 leading-relaxed"
        >
          {quoteLines.map((ql, idx) => (
            <p key={idx}>{renderInlineMarkdown(ql, `bq-${bqKey}-${idx}`)}</p>
          ))}
        </blockquote>,
      );
      continue;
    }

    // Paragraph (coalesce contiguous non-special lines)
    const paraLines: string[] = [line];
    i += 1;
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^```/.test(lines[i]) &&
      !/^(#{1,4})\s+/.test(lines[i]) &&
      !/^\s*[-*•]\s+/.test(lines[i]) &&
      !/^\s*\d+[.)]\s+/.test(lines[i]) &&
      !lines[i].trimStart().startsWith('> ') &&
      !/^(-{3,}|\*{3,}|_{3,})\s*$/.test(lines[i].trim()) &&
      !(
        lines[i].includes('|') &&
        i + 1 < lines.length &&
        lines[i + 1].includes('|') &&
        isTableSeparatorRow(lines[i + 1])
      )
    ) {
      paraLines.push(lines[i]);
      i += 1;
    }
    const pKey = blockKey++;
    blocks.push(
      <p key={`b-${pKey}`} className="my-2 leading-[1.7] whitespace-pre-wrap break-words">
        {renderInlineMarkdown(paraLines.join('\n'), `p-${pKey}`)}
      </p>,
    );
  }

  return (
    <div className="text-[15px] text-[#22171B] dark:text-zinc-100">
      {blocks}
      {isStreaming && (
        <span
          aria-hidden="true"
          className="inline-block w-2 h-4 ml-0.5 -mb-0.5 rounded-[2px] bg-[#1C1014] dark:bg-zinc-200 animate-pulse"
        />
      )}
    </div>
  );
}
