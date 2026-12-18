interface OnewallLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  inverted?: boolean;
  className?: string;
  wordmarkClassName?: string;
}

const SIZE_MAP = {
  sm: {
    iconClass: 'w-7 h-7 sm:w-[30px] sm:h-[30px] rounded-full',
    text: 'text-base sm:text-lg',
    gap: 'gap-2 sm:gap-2.5',
  },
  md: {
    iconClass: 'w-11 h-11 rounded-full',
    text: 'text-2xl',
    gap: 'gap-3',
  },
  lg: {
    iconClass: 'w-12 h-12 sm:w-14 sm:h-14 rounded-full',
    text: 'text-3xl sm:text-4xl',
    gap: 'gap-3',
  },
};

export function OnewallLogo({
  size = 'md',
  showWordmark = true,
  inverted = false,
  className = '',
  wordmarkClassName,
}: OnewallLogoProps) {
  const dims = SIZE_MAP[size];

  return (
    <div className={`inline-flex items-center ${dims.gap} select-none ${className}`}>
      <img
        src="/onewallnewlogo.png?v=8"
        alt={showWordmark ? '' : 'ONEWALL'}
        aria-hidden={showWordmark ? true : undefined}
        className={`shrink-0 object-cover bg-white ring-1 ring-black/10 dark:ring-white/20 ${dims.iconClass} ${
          inverted ? 'drop-shadow-sm' : ''
        }`}
      />

      {showWordmark && (
        <span
          className={`font-serif font-extrabold tracking-[-0.025em] leading-none whitespace-nowrap ${dims.text} ${
            wordmarkClassName
              ? wordmarkClassName
              : inverted
                ? 'text-white'
                : 'text-[#2E0712] dark:text-white'
          }`}
        >
          ONEWALL
        </span>
      )}
    </div>
  );
}
