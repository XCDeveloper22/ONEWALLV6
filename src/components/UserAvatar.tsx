import type { User } from '@supabase/supabase-js';
import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { sanitizeWebsiteAvatarUrl } from '../lib/identity';

function extractInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  return parts
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || 'U';
}

export interface UserAvatarProps {
  src?: string | null;
  name: string;
  user?: User | null;
  alt?: string;
  className?: string;
  roundedClassName?: string;
  fallbackClassName?: string;
  initialsClassName?: string;
  customFallback?: ReactNode;
  draggable?: boolean;
  loading?: 'lazy' | 'eager';
  fetchPriority?: 'high' | 'low' | 'auto';
  style?: CSSProperties;
  ariaHidden?: boolean;
  onImageStatusChange?: (loadedOk: boolean) => void;
}

export function UserAvatar({
  src,
  name,
  user,
  alt,
  className = 'w-9 h-9',
  roundedClassName = 'rounded-full',
  fallbackClassName = 'bg-gradient-to-br from-[#580B1F] to-[#9F1239] text-white font-bold',
  initialsClassName = 'text-xs',
  customFallback,
  draggable,
  loading,
  fetchPriority,
  style,
  ariaHidden,
  onImageStatusChange,
}: UserAvatarProps) {
  const cleanSrc = sanitizeWebsiteAvatarUrl(src, user);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setFailed(false);
    onImageStatusChange?.(Boolean(cleanSrc));
  }, [cleanSrc, onImageStatusChange]);

  useLayoutEffect(() => {
    if (!cleanSrc) {
      setLoaded(false);
      return;
    }
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setLoaded(true);
    } else {
      setLoaded(false);
    }
  }, [cleanSrc]);

  if (cleanSrc && !failed) {
    return (
      <span
        className={`relative inline-flex shrink-0 overflow-hidden ${roundedClassName} ${className}`}
        style={style}
      >
        {!loaded && (
          customFallback !== undefined ? (
            <span className="absolute inset-0 flex items-center justify-center">
              {customFallback}
            </span>
          ) : (
            <span
              className={`absolute inset-0 ${fallbackClassName} ${initialsClassName} flex items-center justify-center select-none`}
              aria-hidden={true}
            >
              {extractInitials(name)}
            </span>
          )
        )}
        <img
          ref={imgRef}
          src={cleanSrc}
          alt={ariaHidden ? '' : (alt ?? name)}
          aria-hidden={ariaHidden}
          referrerPolicy="no-referrer"
          draggable={draggable}
          loading={loading}
          decoding="async"
          fetchPriority={fetchPriority}
          onLoad={(e) => {
            if (e.currentTarget.naturalWidth === 0) {
              setFailed(true);
              onImageStatusChange?.(false);
            } else {
              setLoaded(true);
              onImageStatusChange?.(true);
            }
          }}
          onError={() => {
            setFailed(true);
            onImageStatusChange?.(false);
          }}
          className={`w-full h-full object-cover transition-opacity duration-150 ${
            loaded ? 'opacity-100' : 'opacity-0'
          }`}
        />
      </span>
    );
  }

  if (customFallback !== undefined) {
    return <>{customFallback}</>;
  }

  return (
    <div
      className={`${roundedClassName} ${fallbackClassName} ${initialsClassName} flex items-center justify-center select-none ${className}`}
      aria-hidden={ariaHidden ?? true}
    >
      {extractInitials(name)}
    </div>
  );
}
