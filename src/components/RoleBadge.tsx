import { BadgeCheck, Code2, Crown } from 'lucide-react';

interface UserBadgesProps {
  isOwner?: boolean;
  isDeveloper?: boolean;
  isVerified?: boolean;
  isAnonymous?: boolean;
  compact?: boolean;
  className?: string;
}

export function OwnerBadge({
  compact = false,
  className = '',
}: {
  compact?: boolean;
  className?: string;
}) {
  return (
    <span
      title="ONEWALL Owner"
      aria-label="ONEWALL Owner"
      className={`inline-flex items-center gap-1 rounded-md bg-gradient-to-r from-[#4C0519] via-[#7B1113] to-[#9F1239] border border-[#D4AF37]/70 text-[#F6DF8D] font-mono font-bold tracking-wider uppercase shrink-0 select-none ${
        compact ? 'px-1.5 py-0.5 text-[11px] leading-none' : 'px-2 py-0.5 text-xs leading-none'
      } ${className}`}
    >
      <Crown className={compact ? 'w-3 h-3 text-[#D4AF37]' : 'w-3.5 h-3.5 text-[#D4AF37]'} aria-hidden="true" />
      <span>OWNER</span>
    </span>
  );
}

export function DeveloperBadge({
  compact = false,
  className = '',
}: {
  compact?: boolean;
  className?: string;
}) {
  return (
    <span
      title="ONEWALL Developer"
      aria-label="ONEWALL Developer"
      className={`inline-flex items-center gap-1 rounded-md bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 border border-emerald-400/60 text-emerald-300 font-mono font-bold tracking-wider uppercase shrink-0 select-none ${
        compact ? 'px-1.5 py-0.5 text-[11px] leading-none' : 'px-2 py-0.5 text-xs leading-none'
      } ${className}`}
    >
      <Code2 className={compact ? 'w-3 h-3 text-emerald-300' : 'w-3.5 h-3.5 text-emerald-300'} aria-hidden="true" />
      <span>DEV</span>
    </span>
  );
}

export function VerifiedBadge({
  showLabel = false,
  compact = false,
  className = '',
}: {
  showLabel?: boolean;
  compact?: boolean;
  className?: string;
}) {
  return (
    <span
      title="Verified ONEWALL Member"
      aria-label="Verified"
      className={`inline-flex items-center gap-1 text-sky-600 shrink-0 select-none ${className}`}
    >
      <BadgeCheck
        className={`${compact ? 'w-4 h-4' : 'w-[18px] h-[18px]'} fill-sky-500 text-white`}
        aria-hidden="true"
      />
      {showLabel && (
        <span className="text-xs font-mono font-semibold text-sky-700">Verified</span>
      )}
    </span>
  );
}

export function UserBadges({
  isOwner = false,
  isDeveloper = false,
  isVerified = false,
  isAnonymous = false,
  compact = false,
  className = '',
}: UserBadgesProps) {
  if (isAnonymous) return null;
  if (!isOwner && !isDeveloper && !isVerified) return null;

  return (
    <span className={`inline-flex items-center gap-1 shrink-0 ${className}`}>
      {isOwner && <OwnerBadge compact={compact} />}
      {isDeveloper && <DeveloperBadge compact={compact} />}
      {isVerified && <VerifiedBadge compact={compact} />}
    </span>
  );
}
