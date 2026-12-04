import type { User } from '@supabase/supabase-js';
import { createElement, useCallback, useEffect, useState } from 'react';
import { syncAnonNicknameAcrossPastContent } from '../services/identitySyncService';
import { findBlockedWordMatch } from '../services/moderationService';
import { supabase } from '../supabaseClient';

export const ANON_NICKNAME_MIN = 2;
export const ANON_NICKNAME_MAX = 24;

const ANON_NICKNAME_STORAGE_PREFIX = 'onewall_anon_nickname_v1_';
export const ANON_NICKNAME_EVENT = 'onewall:anon-nickname-updated';

const RESERVED_ANON_NAMES = new Set([
  'anonymous',
  'anon',
  'official',
  'onewall',
  'onewall official',
  'admin',
  'administrator',
  'owner',
  'moderator',
  'mod',
  'system',
  'staff',
  'support',
  'developer',
]);

const RANDOM_ADJECTIVES = [
  'Midnight',
  'Neon',
  'Velvet',
  'Pixel',
  'Crimson',
  'Silent',
  'Lunar',
  'Solar',
  'Frost',
  'Cosmic',
  'Amber',
  'Shadow',
  'Cobalt',
  'Mint',
  'Starry',
  'Misty',
  'Echo',
  'Nova',
  'Hidden',
  'Phantom',
];

const RANDOM_NOUNS = [
  'Fox',
  'Owl',
  'Panda',
  'Comet',
  'Lynx',
  'Raven',
  'Otter',
  'Spark',
  'Wolf',
  'Falcon',
  'Kitsune',
  'Drifter',
  'Sprite',
  'Tiger',
  'Finch',
  'Nebula',
  'Ghost',
  'Voyager',
  'Cipher',
  'Badger',
];

function hashSeed(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

function createPrng(seedNum: number): () => number {
  let a = seedNum >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(rng: () => number, items: readonly T[]): T {
  return items[Math.floor(rng() * items.length) % items.length];
}

export function deriveAnonPixelSeed(seedId: string): string {
  const clean = (seedId || 'onewall-guest').trim();
  const h1 = hashSeed(clean).toString(36);
  const h2 = hashSeed(`ow:${clean}:px`).toString(36);
  return `px-${h1}-${h2}`;
}

const PIXEL_AVATAR_CACHE = new Map<string, string>();

interface BgPalette {
  bg: string;
  accent: string;
}

const BG_PALETTES: readonly BgPalette[] = [
  { bg: '#1A102B', accent: '#3B2363' },
  { bg: '#112233', accent: '#1F4263' },
  { bg: '#2B1019', accent: '#581D31' },
  { bg: '#0F2922', accent: '#1C5243' },
  { bg: '#241B12', accent: '#4D3924' },
  { bg: '#161D33', accent: '#2A3866' },
  { bg: '#26142A', accent: '#52245C' },
  { bg: '#142619', accent: '#254E31' },
  { bg: '#2E1614', accent: '#612A24' },
  { bg: '#12242E', accent: '#214A61' },
  { bg: '#1E1A30', accent: '#3D3563' },
  { bg: '#261E14', accent: '#524028' },
];

const SKIN_TONES = [
  '#FDE2C8',
  '#F5CFA8',
  '#E0AC82',
  '#C68652',
  '#8D5534',
  '#F9D5E5',
  '#CBE4F9',
  '#D0F0C0',
  '#E6D6FF',
  '#FFE4B5',
  '#B8E8E3',
  '#D9DFE8',
] as const;

const HAIR_OR_HAT_COLORS = [
  '#FF5E7E',
  '#F6DF8D',
  '#38BDF8',
  '#A78BFA',
  '#34D399',
  '#FB923C',
  '#F43F5E',
  '#E879F9',
  '#2DD4BF',
  '#FACC15',
  '#818CF8',
  '#FB7185',
  '#FFFFFF',
  '#1E293B',
  '#7C2D12',
] as const;

const OUTFIT_COLORS = [
  '#881337',
  '#1D4ED8',
  '#047857',
  '#7E22CE',
  '#B45309',
  '#BE123C',
  '#0F766E',
  '#4338CA',
  '#0369A1',
  '#374151',
  '#9333EA',
  '#C2410C',
] as const;

const EYE_COLORS = ['#0F172A', '#1E1B4B', '#38BDF8', '#FACC15', '#F43F5E', '#34D399'] as const;

type Archetype =
  | 'classic'
  | 'cat'
  | 'bunny'
  | 'bear'
  | 'robot'
  | 'frog'
  | 'alien'
  | 'knight'
  | 'mage'
  | 'crown'
  | 'headphones'
  | 'punk';

const ARCHETYPES: readonly Archetype[] = [
  'classic',
  'cat',
  'bunny',
  'bear',
  'robot',
  'frog',
  'alien',
  'knight',
  'mage',
  'crown',
  'headphones',
  'punk',
];

function shadeHex(hex: string, amount: number): string {
  const raw = hex.replace('#', '');
  if (raw.length !== 6) return hex;
  const r = Math.max(0, Math.min(255, parseInt(raw.slice(0, 2), 16) + amount));
  const g = Math.max(0, Math.min(255, parseInt(raw.slice(2, 4), 16) + amount));
  const b = Math.max(0, Math.min(255, parseInt(raw.slice(4, 6), 16) + amount));
  return `#${[r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
}

/**
 * Deterministically generates a unique 12x12 pixel-art character SVG data URI
 * for each distinct seedId. Does NOT embed seedId anywhere in the returned SVG.
 */
export function getAnonymousPixelAvatarUrl(seedId: string): string {
  const cleanSeed = (seedId || 'anonymous-seed').trim();
  const cached = PIXEL_AVATAR_CACHE.get(cleanSeed);
  if (cached) return cached;

  const rng = createPrng(hashSeed(cleanSeed));
  const bgPalette = pick(rng, BG_PALETTES);
  const archetype = pick(rng, ARCHETYPES);
  const skin = pick(rng, SKIN_TONES);
  const skinShade = shadeHex(skin, -24);
  const primary = pick(rng, HAIR_OR_HAT_COLORS);
  const primaryShade = shadeHex(primary, -30);
  const outfit = pick(rng, OUTFIT_COLORS);
  const outfitTrim = pick(rng, HAIR_OR_HAT_COLORS);
  const eyeColor = pick(rng, EYE_COLORS);
  const eyeStyle = Math.floor(rng() * 5); // 0: dot, 1: tall, 2: visor/shades, 3: wink, 4: bright pupils
  const mouthStyle = Math.floor(rng() * 5); // 0: smile, 1: flat, 2: open, 3: blush+smile, 4: smirk
  const bgPattern = Math.floor(rng() * 4); // 0: stars, 1: stripe sky, 2: corner pixels, 3: checkerboard dots
  const hairVariant = Math.floor(rng() * 4);
  const shirtPattern = Math.floor(rng() * 4);

  const grid: Array<Array<string | null>> = Array.from({ length: 12 }, () =>
    Array<string | null>(12).fill(null),
  );

  const set = (x: number, y: number, color: string) => {
    if (x >= 0 && x < 12 && y >= 0 && y < 12) {
      grid[y][x] = color;
    }
  };

  const rect = (x: number, y: number, w: number, h: number, color: string) => {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        set(x + dx, y + dy, color);
      }
    }
  };

  // 1. Background pattern
  rect(0, 0, 12, 12, bgPalette.bg);
  if (bgPattern === 0) {
    set(1, 1, bgPalette.accent);
    set(10, 2, bgPalette.accent);
    set(2, 9, bgPalette.accent);
    set(9, 10, bgPalette.accent);
  } else if (bgPattern === 1) {
    rect(0, 0, 12, 3, bgPalette.accent);
  } else if (bgPattern === 2) {
    set(0, 0, bgPalette.accent);
    set(1, 0, bgPalette.accent);
    set(0, 1, bgPalette.accent);
    set(11, 0, bgPalette.accent);
    set(10, 0, bgPalette.accent);
    set(11, 1, bgPalette.accent);
  } else {
    for (let y = 0; y < 12; y += 2) {
      for (let x = (y / 2) % 2; x < 12; x += 2) {
        set(x, y, bgPalette.accent);
      }
    }
  }

  // 2. Outfit / Shoulders (rows 9-11)
  rect(2, 10, 8, 2, outfit);
  rect(3, 9, 6, 1, outfit);
  if (shirtPattern === 0) {
    rect(5, 9, 2, 1, outfitTrim);
    rect(5, 10, 2, 2, outfitTrim);
  } else if (shirtPattern === 1) {
    set(3, 10, outfitTrim);
    set(8, 10, outfitTrim);
    rect(4, 11, 4, 1, outfitTrim);
  } else if (shirtPattern === 2) {
    rect(2, 11, 8, 1, shadeHex(outfit, -22));
    set(4, 10, outfitTrim);
  } else {
    set(4, 9, skinShade);
    set(7, 9, skinShade);
  }

  // 3. Neck & Base Head (columns 3..8, rows 3..8)
  rect(5, 8, 2, 1, skinShade);
  rect(3, 3, 6, 6, skin);
  // Chin/jaw rounding
  set(3, 8, skinShade);
  set(8, 8, skinShade);

  // 4. Archetype Headwear / Ears / Hair
  if (archetype === 'classic') {
    rect(3, 2, 6, 2, primary);
    set(2, 3, primary);
    set(9, 3, primary);
    if (hairVariant === 0) {
      rect(2, 4, 1, 3, primaryShade);
      rect(9, 4, 1, 3, primaryShade);
      set(4, 4, primary);
    } else if (hairVariant === 1) {
      set(3, 1, primary);
      set(5, 1, primary);
      set(7, 1, primary);
      rect(4, 3, 2, 1, primaryShade);
    } else if (hairVariant === 2) {
      rect(2, 4, 1, 4, primary);
      rect(9, 4, 1, 4, primary);
      rect(3, 3, 6, 1, primaryShade);
    } else {
      rect(2, 2, 8, 2, primary);
      set(4, 1, primary);
      set(6, 1, primary);
      set(8, 2, primaryShade);
    }
  } else if (archetype === 'cat') {
    rect(3, 2, 6, 2, primary);
    set(2, 1, primary);
    set(3, 1, primaryShade);
    set(8, 1, primaryShade);
    set(9, 1, primary);
    set(2, 2, primary);
    set(9, 2, primary);
    rect(2, 3, 1, 5, primaryShade);
    rect(9, 3, 1, 5, primaryShade);
  } else if (archetype === 'bunny') {
    rect(3, 0, 2, 3, primary);
    rect(7, 0, 2, 3, primary);
    set(4, 1, outfitTrim);
    set(7, 1, outfitTrim);
    rect(3, 3, 6, 1, primaryShade);
  } else if (archetype === 'bear') {
    rect(2, 2, 2, 2, primary);
    rect(8, 2, 2, 2, primary);
    set(2, 2, primaryShade);
    set(9, 2, primaryShade);
    rect(3, 2, 6, 2, primary);
    rect(4, 6, 4, 2, skinShade);
  } else if (archetype === 'robot') {
    rect(3, 3, 6, 6, primary);
    rect(4, 4, 4, 4, primaryShade);
    set(5, 1, outfitTrim);
    set(6, 1, outfitTrim);
    rect(5, 2, 2, 1, '#94A3B8');
    set(2, 5, outfitTrim);
    set(9, 5, outfitTrim);
  } else if (archetype === 'frog') {
    rect(3, 2, 6, 2, primary);
    rect(2, 1, 2, 2, primary);
    rect(8, 1, 2, 2, primary);
    set(3, 1, '#FFFFFF');
    set(8, 1, '#FFFFFF');
    set(3, 2, '#0F172A');
    set(8, 2, '#0F172A');
  } else if (archetype === 'alien') {
    rect(3, 3, 6, 5, skin);
    set(3, 1, primary);
    set(8, 1, primary);
    set(4, 2, primaryShade);
    set(7, 2, primaryShade);
    rect(4, 2, 4, 1, skinShade);
  } else if (archetype === 'knight') {
    rect(3, 2, 6, 6, primary);
    rect(5, 0, 2, 2, outfitTrim);
    rect(4, 4, 4, 2, '#0F172A');
    rect(4, 7, 4, 2, primaryShade);
  } else if (archetype === 'mage') {
    rect(5, 0, 2, 2, primary);
    rect(4, 2, 4, 1, primary);
    rect(2, 3, 8, 1, outfitTrim);
    rect(3, 4, 6, 1, primaryShade);
  } else if (archetype === 'crown') {
    rect(3, 3, 6, 1, primary);
    rect(3, 1, 6, 2, '#FACC15');
    set(4, 1, bgPalette.bg);
    set(7, 1, bgPalette.bg);
    set(5, 2, outfitTrim);
    set(6, 2, outfitTrim);
  } else if (archetype === 'headphones') {
    rect(3, 1, 6, 1, primaryShade);
    rect(3, 2, 6, 2, primary);
    rect(2, 4, 1, 3, outfitTrim);
    rect(9, 4, 1, 3, outfitTrim);
    set(2, 3, primaryShade);
    set(9, 3, primaryShade);
  } else if (archetype === 'punk') {
    rect(5, 0, 2, 3, primary);
    rect(4, 2, 4, 1, primaryShade);
    set(2, 4, primary);
    set(9, 4, primary);
  }

  // 5. Eyes & Face Details (unless robot/knight full visor)
  if (archetype === 'knight') {
    set(4, 5, '#FACC15');
    set(7, 5, '#FACC15');
  } else if (eyeStyle === 2) {
    // Cool pixel sunglasses
    rect(3, 5, 3, 2, '#0F172A');
    rect(6, 5, 3, 2, '#0F172A');
    rect(5, 5, 2, 1, '#334155');
    set(4, 5, '#38BDF8');
    set(7, 5, '#38BDF8');
  } else if (eyeStyle === 1) {
    rect(4, 4, 1, 2, eyeColor);
    rect(7, 4, 1, 2, eyeColor);
  } else if (eyeStyle === 3) {
    set(4, 5, eyeColor);
    set(7, 5, eyeColor);
    set(8, 5, eyeColor);
  } else if (eyeStyle === 4) {
    set(4, 5, '#FFFFFF');
    set(7, 5, '#FFFFFF');
    set(4, 4, eyeColor);
    set(7, 4, eyeColor);
  } else {
    set(4, 5, eyeColor);
    set(7, 5, eyeColor);
  }

  // 6. Mouth / Blush
  if (archetype !== 'knight') {
    if (mouthStyle === 0) {
      set(5, 7, '#7C2D12');
      set(6, 7, '#7C2D12');
    } else if (mouthStyle === 1) {
      set(5, 7, skinShade);
      set(6, 7, skinShade);
    } else if (mouthStyle === 2) {
      rect(5, 7, 2, 1, '#BE123C');
    } else if (mouthStyle === 3) {
      set(3, 6, '#FDA4AF');
      set(8, 6, '#FDA4AF');
      set(5, 7, '#881337');
      set(6, 7, '#881337');
    } else {
      set(5, 7, '#7C2D12');
      set(7, 6, '#7C2D12');
    }
  }

  // Build crisp SVG string
  let rects = '';
  for (let y = 0; y < 12; y++) {
    for (let x = 0; x < 12; x++) {
      const fill = grid[y][x];
      if (fill) {
        rects += `<rect x="${x}" y="${y}" width="1" height="1" fill="${fill}"/>`;
      }
    }
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 12" shape-rendering="crispEdges">${rects}</svg>`;
  const uri = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  if (PIXEL_AVATAR_CACHE.size > 600) {
    PIXEL_AVATAR_CACHE.clear();
  }
  PIXEL_AVATAR_CACHE.set(cleanSeed, uri);
  return uri;
}

export function AnonymousPixelAvatar({
  seedId,
  alt = 'Anonymous pixel avatar',
  className = 'w-8 h-8 rounded-full',
}: {
  seedId: string;
  alt?: string;
  className?: string;
}) {
  const src = getAnonymousPixelAvatarUrl(seedId);
  return createElement('img', {
    src,
    alt,
    draggable: false,
    decoding: 'async',
    className: `${className} object-cover select-none shrink-0`,
    style: { imageRendering: 'pixelated' },
  });
}

export function generateRandomAnonNickname(seed?: string): string {
  const rng = seed ? createPrng(hashSeed(`${seed}-${Date.now()}-${Math.random()}`)) : Math.random;
  const adj = pick(rng, RANDOM_ADJECTIVES);
  const noun = pick(rng, RANDOM_NOUNS);
  const num = Math.floor(rng() * 90) + 10;
  return `${adj}${noun}${num}`.slice(0, ANON_NICKNAME_MAX);
}

export function getStoredAnonNickname(
  userId: string,
  user?: User | null,
): string {
  if (typeof window !== 'undefined' && userId) {
    try {
      const localVal = window.localStorage.getItem(`${ANON_NICKNAME_STORAGE_PREFIX}${userId}`);
      if (localVal && localVal.trim().length >= ANON_NICKNAME_MIN) {
        return localVal.trim().slice(0, ANON_NICKNAME_MAX);
      }
    } catch {
      // Ignore storage access issues
    }
  }

  const meta = user?.user_metadata as Record<string, unknown> | undefined;
  const metaVal =
    typeof meta?.onewall_anon_nickname === 'string' ? meta.onewall_anon_nickname.trim() : '';
  if (metaVal.length >= ANON_NICKNAME_MIN) {
    if (typeof window !== 'undefined' && userId) {
      try {
        window.localStorage.setItem(
          `${ANON_NICKNAME_STORAGE_PREFIX}${userId}`,
          metaVal.slice(0, ANON_NICKNAME_MAX),
        );
      } catch {
        // Ignore
      }
    }
    return metaVal.slice(0, ANON_NICKNAME_MAX);
  }

  return '';
}

export function hasConfiguredAnonNickname(
  userId: string,
  user?: User | null,
): boolean {
  return getStoredAnonNickname(userId, user).length >= ANON_NICKNAME_MIN;
}

export function validateAnonNickname(
  raw: string,
  blockedWords: string[] = [],
): { ok: true; value: string } | { ok: false; error: string } {
  const clean = raw.replace(/\s+/g, ' ').trim();
  if (clean.length < ANON_NICKNAME_MIN) {
    return {
      ok: false,
      error: `Nickname must be at least ${ANON_NICKNAME_MIN} characters.`,
    };
  }
  if (clean.length > ANON_NICKNAME_MAX) {
    return {
      ok: false,
      error: `Nickname must be ${ANON_NICKNAME_MAX} characters or fewer.`,
    };
  }
  if (!/^[\p{L}\p{N}_\-.\s]+$/u.test(clean)) {
    return {
      ok: false,
      error: 'Use letters, numbers, spaces, hyphens, underscores, or periods only.',
    };
  }
  if (RESERVED_ANON_NAMES.has(clean.toLowerCase())) {
    return {
      ok: false,
      error: 'Please choose a unique nickname (reserved label cannot be used).',
    };
  }
  if (blockedWords.length > 0) {
    const blockedMatch = findBlockedWordMatch(clean, blockedWords);
    if (blockedMatch) {
      return {
        ok: false,
        error: `Nickname contains a restricted word ("${blockedMatch}").`,
      };
    }
  }
  return { ok: true, value: clean };
}

export async function saveAnonNickname(
  userId: string,
  rawNickname: string,
  blockedWords: string[] = [],
): Promise<string> {
  const validation = validateAnonNickname(rawNickname, blockedWords);
  if (!validation.ok) {
    throw new Error(validation.error);
  }
  const clean = validation.value;

  if (typeof window !== 'undefined' && userId) {
    try {
      window.localStorage.setItem(`${ANON_NICKNAME_STORAGE_PREFIX}${userId}`, clean);
      window.dispatchEvent(
        new CustomEvent(ANON_NICKNAME_EVENT, { detail: { userId, nickname: clean } }),
      );
    } catch {
      // Ignore storage errors
    }
  }

  try {
    await supabase.auth.updateUser({
      data: { onewall_anon_nickname: clean },
    });
  } catch {
    // Local cache already saved; metadata sync is best-effort
  }

  await syncAnonNicknameAcrossPastContent({
    userId,
    anonNickname: clean,
  });

  return clean;
}

export function useAnonymousNickname(user: User | null | undefined) {
  const userId = user?.id ?? '';
  const [nickname, setNickname] = useState<string>(() =>
    userId ? getStoredAnonNickname(userId, user) : '',
  );

  useEffect(() => {
    if (!userId) {
      setNickname('');
      return;
    }
    setNickname(getStoredAnonNickname(userId, user));

    const onCustom = (e: Event) => {
      const detail = (e as CustomEvent<{ userId?: string; nickname?: string }>).detail;
      if (detail?.userId === userId && typeof detail.nickname === 'string') {
        setNickname(detail.nickname);
      }
    };

    const onStorage = (e: StorageEvent) => {
      if (e.key === `${ANON_NICKNAME_STORAGE_PREFIX}${userId}`) {
        setNickname(getStoredAnonNickname(userId, user));
      }
    };

    window.addEventListener(ANON_NICKNAME_EVENT, onCustom);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(ANON_NICKNAME_EVENT, onCustom);
      window.removeEventListener('storage', onStorage);
    };
  }, [userId, user]);

  const updateNickname = useCallback(
    async (nextNickname: string, blockedWords: string[] = []) => {
      if (!userId) {
        throw new Error('Sign in required to set your anonymous nickname.');
      }
      const saved = await saveAnonNickname(userId, nextNickname, blockedWords);
      setNickname(saved);
      return saved;
    },
    [userId],
  );

  return {
    anonNickname: nickname,
    hasAnonNickname: nickname.length >= ANON_NICKNAME_MIN,
    updateAnonNickname: updateNickname,
  };
}
