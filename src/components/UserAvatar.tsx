import type { User } from '@supabase/supabase-js';
import { type CSSProperties, type ReactNode, useEffect, useState } from 'react';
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
  style,
  ariaHidden,
  onImageStatusChange,
}: UserAvatarProps) {
  const cleanSrc = sanitizeWebsiteAvatarUrl(src, user);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    onImageStatusChange?.(Boolean(cleanSrc));
  }, [cleanSrc, onImageStatusChange]);

  if (cleanSrc && !failed) {
    return (
      <img
        src={cleanSrc}
        alt={ariaHidden ? '' : (alt ?? name)}
        aria-hidden={ariaHidden}
        referrerPolicy="no-referrer"
        draggable={draggable}
        loading={loading}
        style={style}
        onLoad={(e) => {
          if (e.currentTarget.naturalWidth === 0) {
            setFailed(true);
            onImageStatusChange?.(false);
          } else {
            onImageStatusChange?.(true);
          }
        }}
        onError={() => {
          setFailed(true);
          onImageStatusChange?.(false);
        }}
        className={`${roundedClassName} object-cover ${className}`}
      />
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
