/**
 * Formats AI-generated academic outputs into clean, formal prose and structured sections
 * free of Markdown syntax (no **, no #, no - bullet dashes).
 */
export function formatFormalAcademicText(raw: string): string {
  if (!raw) return '';

  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  const cleanedLines: string[] = [];
  let topListCounter = 0;
  let subListCounter = 0;

  for (const originalLine of lines) {
    let line = originalLine;

    // Skip markdown code fences and horizontal rules
    if (/^\s*```/.test(line) || /^\s*[-*_]{3,}\s*$/.test(line)) {
      continue;
    }

    // Strip markdown heading prefixes (#, ##, ###, etc.)
    line = line.replace(/^\s*#{1,6}\s+/, '');

    // Strip markdown bold, italic, and inline code symbols
    line = line
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/__([^_]+)__/g, '$1')
      .replace(/\*([^*\n]+)\*/g, '$1')
      .replace(/\*\*/g, '')
      .replace(/`([^`]+)`/g, '$1');

    // Convert indented sub-bullets (-, *, •) into formal lettered points (a., b., ...)
    const subBulletMatch = line.match(/^(\s{2,})[-*•+]\s+(.*)$/);
    if (subBulletMatch) {
      subListCounter += 1;
      const letter = String.fromCharCode(96 + (((subListCounter - 1) % 26) + 1));
      const body = subBulletMatch[2].replace(/\s+[-–—]{1,2}\s+/g, ': ').trim();
      cleanedLines.push(`   ${letter}. ${body}`);
      continue;
    }

    // Convert top-level bullets (-, *, •) into numbered points (1., 2., ...)
    const topBulletMatch = line.match(/^\s*[-*•+]\s+(.*)$/);
    if (topBulletMatch) {
      topListCounter += 1;
      subListCounter = 0;
      const body = topBulletMatch[1].replace(/\s+[-–—]{1,2}\s+/g, ': ').trim();
      cleanedLines.push(`${topListCounter}. ${body}`);
      continue;
    }

    // Reset counters when leaving a bulleted block on non-empty, non-indented text
    if (!line.trim()) {
      topListCounter = 0;
      subListCounter = 0;
      cleanedLines.push('');
      continue;
    }

    if (!/^\s*\d+\./.test(line)) {
      topListCounter = 0;
      subListCounter = 0;
    } else {
      subListCounter = 0;
    }

    // Replace standalone spaced dashes (e.g. "Topic - Overview") with formal colons
    line = line.replace(/\s+[-–—]{1,2}\s+/g, ': ');

    // Remove any stray leading/trailing asterisks left by malformed markdown
    line = line.replace(/^\s*\*+\s*/, '').replace(/\*+/g, '');

    cleanedLines.push(line.trimEnd());
  }

  return cleanedLines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
