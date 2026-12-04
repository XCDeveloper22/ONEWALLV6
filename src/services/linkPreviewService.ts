export interface LinkPreviewData {
  url: string;
  domain: string;
  title: string;
  description: string;
  image: string;
  favicon: string;
  ok: boolean;
}

const SAFE_BARE_TLDS =
  '(?:com|org|net|edu|gov|io|gg|app|dev|online|tech|cloud|ai|xyz|info|biz|uk|ca|au|de|fr|jp|ph|sg|kr|tw|nz|eu|co\\.(?:uk|jp|kr|nz|in|id|za)|com\\.(?:ph|au|sg|my|tw|br))';

const PATH_REQUIRED_TLDS =
  '(?:co|me|tv|ly|to|us|in|be|fm|gl|cc|sh|so|lol|link|site|club|page|store|shop|space|live|pro|id|my)';

const URL_MATCH_REGEX = new RegExp(
  `https?:\\/\\/[^\\s<>"'\`\\]]+|(?:^|[\\s(\\[{"'])(?:www\\.[a-zA-Z0-9-]+(?:\\.[a-zA-Z0-9-]+)+(?:\\/[^\\s<>"'\`\\]]*)?|[a-zA-Z0-9-]+(?:\\.[a-zA-Z0-9-]+)*\\.${SAFE_BARE_TLDS}(?:(?:\\/[^\\s<>"'\`\\]]*)|(?:\\?[^\\s<>"'\`\\]]*))?|[a-zA-Z0-9-]+(?:\\.[a-zA-Z0-9-]+)*\\.${PATH_REQUIRED_TLDS}(?:\\/[^\\s<>"'\`\\]]+|\\?[^\\s<>"'\`\\]]+))`,
  'gi',
);
const previewCache = new Map<string, LinkPreviewData>();
const inflightRequests = new Map<string, Promise<LinkPreviewData>>();

export function stripTrailingUrlPunctuation(raw: string): string {
  let cleaned = raw.trim().replace(/[.,!?;:'"\]}]+$/g, '');
  while (cleaned.endsWith(')')) {
    const opens = (cleaned.match(/\(/g) || []).length;
    const closes = (cleaned.match(/\)/g) || []).length;
    if (closes > opens) {
      cleaned = cleaned.slice(0, -1).replace(/[.,!?;:'"\]}]+$/g, '');
    } else {
      break;
    }
  }
  return cleaned;
}

export function normalizeDetectedUrl(raw: string): string | null {
  const cleaned = stripTrailingUrlPunctuation(raw);
  if (!cleaned) return null;
  const withScheme = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      if (parsed.hostname !== 'localhost') return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function extractUniqueUrls(text: string, limit = 4): string[] {
  if (!text) return [];
  const seen = new Set<string>();
  const unique: string[] = [];

  URL_MATCH_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = URL_MATCH_REGEX.exec(text)) !== null) {
    const rawToken = match[0].replace(/^[\s(\[{"']+/, '');
    if (!rawToken) continue;
    const startIdx = match.index + (match[0].length - rawToken.length);
    const prevChar = startIdx > 0 ? text[startIdx - 1] : '';
    if (prevChar === '@') continue;

    const normalized = normalizeDetectedUrl(rawToken);
    if (!normalized) continue;
    const dedupeKey = normalized.replace(/\/+$/, '').toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    unique.push(normalized);
    if (unique.length >= limit) break;
  }

  return unique;
}

export function getDomainFallback(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, '');
  } catch {
    return url;
  }
}

export async function fetchLinkPreview(url: string): Promise<LinkPreviewData> {
  const cached = previewCache.get(url);
  if (cached) return cached;

  const existing = inflightRequests.get(url);
  if (existing) return existing;

  const domain = getDomainFallback(url);
  const fallback: LinkPreviewData = {
    url,
    domain,
    title: '',
    description: '',
    image: '',
    favicon: `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`,
    ok: false,
  };

  const promise = (async () => {
    try {
      const resp = await fetch(`/api/link-preview?url=${encodeURIComponent(url)}`);
      if (!resp.ok) {
        previewCache.set(url, fallback);
        return fallback;
      }
      const data = (await resp.json()) as Partial<LinkPreviewData>;
      const result: LinkPreviewData = {
        url: typeof data.url === 'string' && data.url ? data.url : url,
        domain: typeof data.domain === 'string' && data.domain ? data.domain : domain,
        title: typeof data.title === 'string' ? data.title : '',
        description: typeof data.description === 'string' ? data.description : '',
        image: typeof data.image === 'string' ? data.image : '',
        favicon:
          typeof data.favicon === 'string' && data.favicon
            ? data.favicon
            : fallback.favicon,
        ok: Boolean(data.ok),
      };
      previewCache.set(url, result);
      return result;
    } catch {
      previewCache.set(url, fallback);
      return fallback;
    } finally {
      inflightRequests.delete(url);
    }
  })();

  inflightRequests.set(url, promise);
  return promise;
}
