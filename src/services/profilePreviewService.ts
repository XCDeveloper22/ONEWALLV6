import type { ResolvedMemberProfile } from '../components/ProfileView';
import { sanitizeWebsiteAvatarUrl } from '../lib/identity';
import { supabase } from '../supabaseClient';
import type { BannerTone } from '../types/social';

export interface ParsedOnewallProfileUrl {
  url: string;
  identifier: string;
  isUuid: boolean;
  domain: string;
}

export interface OnewallProfilePreviewProfile {
  user_id: string;
  display_name: string;
  username: string;
  bio: string;
  avatar_url: string;
  cover_url: string;
  banner_tone: BannerTone;
  is_owner: boolean;
  is_developer?: boolean;
  is_verified: boolean;
}

export interface OnewallProfilePreviewResult {
  status: 'found' | 'unavailable';
  url: string;
  identifier: string;
  domain: string;
  profile: OnewallProfilePreviewProfile | null;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const USERNAME_OR_ID_REGEX = /^[a-zA-Z0-9._@-]{1,80}$/;

const PROFILE_SLOT_PATH_REGEX =
  /^\/u\/[a-zA-Z0-9_-]+\/apps\/profile(?:\/([a-zA-Z0-9._@-]+))?(?:\.html)?\/?$/i;
const PROFILE_TOP_PATH_REGEX =
  /^\/profile(?:\/([a-zA-Z0-9._@-]+))?(?:\.html)?\/?$/i;

const STATIC_ONEWALL_HOSTS = new Set([
  'onewall.online',
  'www.onewall.online',
]);

const FOUND_CACHE_TTL_MS = 5 * 60 * 1000;
const UNAVAILABLE_CACHE_TTL_MS = 60 * 1000;

const profileCache = new Map<
  string,
  { result: OnewallProfilePreviewResult; expiresAt: number }
>();
const inflightProfileLookups = new Map<
  string,
  Promise<OnewallProfilePreviewResult>
>();

function isAllowedOnewallHost(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase();
  if (!lower) return false;
  if (STATIC_ONEWALL_HOSTS.has(lower)) return true;
  if (typeof window !== 'undefined' && window.location?.hostname) {
    return lower === window.location.hostname.trim().toLowerCase();
  }
  return false;
}

function escapePostgrestLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function normalizeBannerTone(raw: unknown): BannerTone {
  if (
    raw === 'maroon' ||
    raw === 'rosewood' ||
    raw === 'obsidian' ||
    raw === 'crimson'
  ) {
    return raw;
  }
  return 'maroon';
}

function sanitizeOptionalCoverUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return '';
  }
  return '';
}

export function parseOnewallProfileUrl(
  rawUrl: string,
): ParsedOnewallProfileUrl | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }

  if (!isAllowedOnewallHost(parsed.hostname)) {
    return null;
  }

  const slotMatch = parsed.pathname.match(PROFILE_SLOT_PATH_REGEX);
  const topMatch = slotMatch ? null : parsed.pathname.match(PROFILE_TOP_PATH_REGEX);
  if (!slotMatch && !topMatch) {
    return null;
  }

  const pathIdentifier = slotMatch?.[1] || topMatch?.[1] || '';
  const queryIdentifier = parsed.searchParams.get('user') || '';
  const rawIdentifier = (queryIdentifier || pathIdentifier).trim().replace(/^@+/, '');

  if (!rawIdentifier || !USERNAME_OR_ID_REGEX.test(rawIdentifier)) {
    return null;
  }

  const normalizedHost = parsed.hostname.replace(/^www\./i, '').toLowerCase();
  return {
    url: parsed.toString(),
    identifier: rawIdentifier,
    isUuid: UUID_REGEX.test(rawIdentifier),
    domain: STATIC_ONEWALL_HOSTS.has(parsed.hostname.toLowerCase())
      ? 'onewall.online'
      : normalizedHost || 'onewall.online',
  };
}

function findInMembersMap(
  parsed: ParsedOnewallProfileUrl,
  membersMap?: Record<string, ResolvedMemberProfile>,
): OnewallProfilePreviewProfile | null {
  if (!membersMap) return null;

  let matched: ResolvedMemberProfile | undefined;
  if (parsed.isUuid) {
    matched = membersMap[parsed.identifier];
  } else {
    const targetLower = parsed.identifier.toLowerCase();
    matched = Object.values(membersMap).find(
      (member) =>
        member.username && member.username.trim().toLowerCase() === targetLower,
    );
  }

  if (!matched || !matched.user_id) return null;

  const displayName = (matched.display_name || '').trim();
  const username = (matched.username || '').trim();
  if (!displayName && !username) return null;

  return {
    user_id: matched.user_id,
    display_name: displayName || (username ? `@${username}` : 'ONEWALL Member'),
    username,
    bio: (matched.bio || '').trim(),
    avatar_url: sanitizeWebsiteAvatarUrl(matched.avatar_url),
    cover_url: sanitizeOptionalCoverUrl(matched.cover_url),
    banner_tone: normalizeBannerTone(matched.banner_tone),
    is_owner: Boolean(matched.is_owner),
    is_developer: Boolean(matched.is_developer),
    is_verified: Boolean(matched.is_verified),
  };
}

export async function resolveOnewallProfilePreview(
  rawUrl: string,
  membersMap?: Record<string, ResolvedMemberProfile>,
): Promise<OnewallProfilePreviewResult | null> {
  const parsed = parseOnewallProfileUrl(rawUrl);
  if (!parsed) return null;

  const cacheKey = parsed.isUuid
    ? `id:${parsed.identifier.toLowerCase()}`
    : `user:${parsed.identifier.toLowerCase()}`;

  const fromMembersMap = findInMembersMap(parsed, membersMap);
  if (fromMembersMap) {
    const result: OnewallProfilePreviewResult = {
      status: 'found',
      url: parsed.url,
      identifier: parsed.identifier,
      domain: parsed.domain,
      profile: fromMembersMap,
    };
    profileCache.set(cacheKey, {
      result,
      expiresAt: Date.now() + FOUND_CACHE_TTL_MS,
    });
    return result;
  }

  const cached = profileCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return {
      ...cached.result,
      url: parsed.url,
      domain: parsed.domain,
    };
  }

  const inflight = inflightProfileLookups.get(cacheKey);
  if (inflight) {
    const shared = await inflight;
    return {
      ...shared,
      url: parsed.url,
      domain: parsed.domain,
    };
  }

  const lookupPromise = (async (): Promise<OnewallProfilePreviewResult> => {
    const unavailableResult: OnewallProfilePreviewResult = {
      status: 'unavailable',
      url: parsed.url,
      identifier: parsed.identifier,
      domain: parsed.domain,
      profile: null,
    };

    try {
      const selectCols =
        'user_id, display_name, username, bio, avatar_url, cover_url, banner_tone, is_owner, is_developer, is_verified';
      const fallbackCols =
        'user_id, display_name, username, bio, avatar_url, cover_url, banner_tone, is_owner, is_verified';

      const runLookup = async (cols: string) => {
        const q = supabase.from('user_profiles').select(cols);
        return parsed.isUuid
          ? q.eq('user_id', parsed.identifier).limit(1).maybeSingle()
          : q.ilike('username', escapePostgrestLike(parsed.identifier)).limit(1).maybeSingle();
      };

      let { data, error } = await runLookup(selectCols);
      if (
        error &&
        (error.code === '42703' ||
          error.code === 'PGRST204' ||
          (error.message ?? '').toLowerCase().includes('is_developer'))
      ) {
        const retry = await runLookup(fallbackCols);
        data = retry.data;
        error = retry.error;
      }

      if (error || !data) {
        profileCache.set(cacheKey, {
          result: unavailableResult,
          expiresAt: Date.now() + UNAVAILABLE_CACHE_TTL_MS,
        });
        return unavailableResult;
      }

      const row = data as unknown as Record<string, unknown>;
      const userId = typeof row.user_id === 'string' ? row.user_id : '';
      if (!userId) {
        profileCache.set(cacheKey, {
          result: unavailableResult,
          expiresAt: Date.now() + UNAVAILABLE_CACHE_TTL_MS,
        });
        return unavailableResult;
      }

      const username = typeof row.username === 'string' ? row.username.trim() : '';
      const displayName =
        typeof row.display_name === 'string' && row.display_name.trim()
          ? row.display_name.trim()
          : username || 'ONEWALL Member';

      const foundResult: OnewallProfilePreviewResult = {
        status: 'found',
        url: parsed.url,
        identifier: parsed.identifier,
        domain: parsed.domain,
        profile: {
          user_id: userId,
          display_name: displayName,
          username,
          bio: typeof row.bio === 'string' ? row.bio.trim() : '',
          avatar_url: sanitizeWebsiteAvatarUrl(
            typeof row.avatar_url === 'string' ? row.avatar_url : '',
          ),
          cover_url: sanitizeOptionalCoverUrl(row.cover_url),
          banner_tone: normalizeBannerTone(row.banner_tone),
          is_owner: Boolean(row.is_owner),
          is_developer: Boolean(row.is_developer),
          is_verified: Boolean(row.is_verified),
        },
      };

      profileCache.set(cacheKey, {
        result: foundResult,
        expiresAt: Date.now() + FOUND_CACHE_TTL_MS,
      });
      return foundResult;
    } catch {
      profileCache.set(cacheKey, {
        result: unavailableResult,
        expiresAt: Date.now() + UNAVAILABLE_CACHE_TTL_MS,
      });
      return unavailableResult;
    } finally {
      inflightProfileLookups.delete(cacheKey);
    }
  })();

  inflightProfileLookups.set(cacheKey, lookupPromise);
  return lookupPromise;
}

export async function fetchOnewallProfileByIdentifier(
  rawIdentifier: string,
): Promise<OnewallProfilePreviewProfile | null> {
  const cleaned = rawIdentifier.trim().replace(/^@+/, '');
  if (!cleaned || !USERNAME_OR_ID_REGEX.test(cleaned)) return null;
  const syntheticUrl = `https://www.onewall.online/u/4/apps/profile?user=${encodeURIComponent(cleaned)}`;
  const res = await resolveOnewallProfilePreview(syntheticUrl);
  return res?.status === 'found' ? res.profile : null;
}
