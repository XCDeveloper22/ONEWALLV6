import type { AchievementBadgeIconKey } from '../types/communityPlus';

interface IconProps {
  className?: string;
}

/**
 * Original ONEWALL hexagonal milestone crest with central architectural pillar and stepped chevrons.
 * Designed specifically for ONEWALL milestones with zero star motifs.
 */
export function OnewallMilestoneCrest({ className = 'w-5 h-5' }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M12 2.25L20 6.75V13.6C20 17.75 16.65 20.65 12 22C7.35 20.65 4 17.75 4 13.6V6.75L12 2.25Z"
        fill="currentColor"
        fillOpacity="0.14"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path
        d="M10.2 8.2L12.3 6.8V16.6"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M9.6 16.6H14.6"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <path
        d="M7.2 10.6V13.8M16.8 10.6V13.8"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        opacity="0.7"
      />
    </svg>
  );
}

/**
 * Original concentric beacon glyph for "Next Closest Milestones" (no star/sparkle shapes).
 */
export function MilestoneTargetGlyph({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <circle
        cx="12"
        cy="12"
        r="8.75"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeDasharray="3.2 2.4"
      />
      <circle
        cx="12"
        cy="12"
        r="4.75"
        fill="currentColor"
        fillOpacity="0.16"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <path
        d="M12 12L17.5 6.5M17.5 6.5H14.5M17.5 6.5V9.5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Original bespoke ONEWALL milestone badge icon set.
 */
export function MilestoneOriginalBadgeIcon({
  iconKey,
  className = 'w-4 h-4',
}: {
  iconKey: AchievementBadgeIconKey;
  className?: string;
}) {
  switch (iconKey) {
    case 'megaphone':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M4.5 10.2V13.8C4.5 14.5 5 15 5.7 15H8.3L14.8 18.2V5.8L8.3 9H5.7C5 9 4.5 9.5 4.5 10.2Z"
            fill="currentColor"
            fillOpacity="0.16"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path
            d="M8.5 15L9.7 19.2H11.8L10.7 15.8"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M17.6 9.3C18.5 10.7 18.5 13.3 17.6 14.7M19.8 7.5C21.3 10.1 21.3 13.9 19.8 16.5"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'bulb':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M9.2 16.2C9.2 14.6 7 13.2 7 10C7 7.1 9.2 4.8 12 4.8C14.8 4.8 17 7.1 17 10C17 13.2 14.8 14.6 14.8 16.2H9.2Z"
            fill="currentColor"
            fillOpacity="0.16"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path
            d="M10.4 10.4L12 12L13.6 10.4M12 12V16"
            stroke="currentColor"
            strokeWidth="1.65"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M9.6 18.6H14.4M10.4 20.8H13.6"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'cards':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <rect
            x="4"
            y="6.2"
            width="10.2"
            height="13.2"
            rx="2.2"
            fill="currentColor"
            fillOpacity="0.14"
            stroke="currentColor"
            strokeWidth="1.8"
          />
          <path
            d="M14.2 8.2H17.8C19 8.2 20 9.2 20 10.4V18.8C20 20 19 21 17.8 21H10.6C9.6 21 8.8 20.3 8.5 19.4"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <circle cx="9.1" cy="12.8" r="1.9" stroke="currentColor" strokeWidth="1.7" />
        </svg>
      );

    case 'flame':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M12.6 3.3C12.8 6.4 16.9 8.2 17.7 12.6C18.4 16.6 15.5 20.4 12 20.4C8.4 20.4 5.7 17.6 6.2 13.7C6.5 11.4 8.1 9.6 9.3 8.3C9.6 10 10.5 10.8 11.2 10.8C10.9 8.2 11.4 5.4 12.6 3.3Z"
            fill="currentColor"
            fillOpacity="0.16"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path
            d="M12 13.2C10.8 14.3 10.3 15.7 10.9 17.1C11.3 18 12.6 18 13.1 17.1C13.7 15.8 13.2 14.3 12 13.2Z"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'message':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M4.5 6.4C4.5 5.1 5.6 4 6.9 4H17.1C18.4 4 19.5 5.1 19.5 6.4V13.8C19.5 15.1 18.4 16.2 17.1 16.2H10.1L6.2 19.6V16.2H6.9C5.6 16.2 4.5 15.1 4.5 13.8V6.4Z"
            fill="currentColor"
            fillOpacity="0.15"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path
            d="M8.5 8.8H15.5M8.5 12H13.1"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'users':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <circle
            cx="9.2"
            cy="8.3"
            r="3.1"
            fill="currentColor"
            fillOpacity="0.15"
            stroke="currentColor"
            strokeWidth="1.8"
          />
          <path
            d="M3.8 18.6C4.2 15.6 6.5 14 9.2 14C11.9 14 14.2 15.6 14.6 18.6"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <circle cx="16.4" cy="9.2" r="2.3" stroke="currentColor" strokeWidth="1.75" />
          <path
            d="M15.8 14.3C18 14.6 19.7 16.1 20.1 18.5"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'heart':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M12 19.8C12 19.8 4.4 14.9 4.4 9.3C4.4 6.7 6.4 4.8 8.8 4.8C10.3 4.8 11.4 5.6 12 6.6C12.6 5.6 13.7 4.8 15.2 4.8C17.6 4.8 19.6 6.7 19.6 9.3C19.6 14.9 12 19.8 12 19.8Z"
            fill="currentColor"
            fillOpacity="0.16"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path
            d="M7.8 8.4C8.2 7.6 8.9 7.2 9.7 7.1"
            stroke="currentColor"
            strokeWidth="1.65"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'book':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M4.2 5.6C4.2 4.9 4.8 4.4 5.5 4.4H9.8C11 4.4 12 5.4 12 6.6V19.2C11.2 18.3 10.1 17.8 8.8 17.8H5.5C4.8 17.8 4.2 17.3 4.2 16.6V5.6Z"
            fill="currentColor"
            fillOpacity="0.15"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path
            d="M19.8 5.6C19.8 4.9 19.2 4.4 18.5 4.4H14.2C13 4.4 12 5.4 12 6.6V19.2C12.8 18.3 13.9 17.8 15.2 17.8H18.5C19.2 17.8 19.8 17.3 19.8 16.6V5.6Z"
            fill="currentColor"
            fillOpacity="0.1"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path
            d="M7 8.4H9.4M14.6 8.4H17"
            stroke="currentColor"
            strokeWidth="1.65"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'gamepad':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <rect
            x="3.2"
            y="6.8"
            width="17.6"
            height="10.4"
            rx="4.6"
            fill="currentColor"
            fillOpacity="0.15"
            stroke="currentColor"
            strokeWidth="1.8"
          />
          <path
            d="M8.4 9.8V14.2M6.2 12H10.6"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <circle cx="15.2" cy="13.1" r="1.05" fill="currentColor" />
          <circle cx="17.6" cy="10.9" r="1.05" fill="currentColor" />
        </svg>
      );

    case 'trophy':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M7.5 4.5H16.5V10.1C16.5 12.8 14.5 14.8 12 14.8C9.5 14.8 7.5 12.8 7.5 10.1V4.5Z"
            fill="currentColor"
            fillOpacity="0.16"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path
            d="M7.5 6.3H4.7V8.7C4.7 10.2 5.9 11.4 7.5 11.4M16.5 6.3H19.3V8.7C19.3 10.2 18.1 11.4 16.5 11.4"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M12 14.8V19.2M8.4 19.5H15.6"
            stroke="currentColor"
            strokeWidth="1.85"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'bag':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M5.4 8.2H18.6L19.6 19.2C19.7 19.9 19.1 20.5 18.4 20.5H5.6C4.9 20.5 4.3 19.9 4.4 19.2L5.4 8.2Z"
            fill="currentColor"
            fillOpacity="0.15"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path
            d="M8.8 8.2V6.7C8.8 4.9 10.2 3.5 12 3.5C13.8 3.5 15.2 4.9 15.2 6.7V8.2"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <path
            d="M9.4 12.2H14.6"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'calendar':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <rect
            x="4"
            y="5.6"
            width="16"
            height="14.4"
            rx="2.6"
            fill="currentColor"
            fillOpacity="0.14"
            stroke="currentColor"
            strokeWidth="1.8"
          />
          <path
            d="M8 3.6V6.8M16 3.6V6.8M4.2 9.8H19.8"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <rect x="8.2" y="12.6" width="3.2" height="3.2" rx="0.8" fill="currentColor" />
        </svg>
      );

    case 'compass':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <circle
            cx="12"
            cy="12"
            r="8.5"
            fill="currentColor"
            fillOpacity="0.14"
            stroke="currentColor"
            strokeWidth="1.8"
          />
          <path
            d="M14.9 9.1L13.1 13.1L9.1 14.9L10.9 10.9L14.9 9.1Z"
            fill="currentColor"
            fillOpacity="0.28"
            stroke="currentColor"
            strokeWidth="1.65"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'help':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <rect
            x="4"
            y="4.5"
            width="16"
            height="15"
            rx="3.4"
            fill="currentColor"
            fillOpacity="0.14"
            stroke="currentColor"
            strokeWidth="1.8"
          />
          <path
            d="M9.6 9.6C9.6 8.3 10.7 7.4 12 7.4C13.4 7.4 14.4 8.3 14.4 9.5C14.4 10.9 12.2 11.4 12.2 12.9"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <circle cx="12.2" cy="15.9" r="1.05" fill="currentColor" />
        </svg>
      );

    case 'camera':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M4.5 8.5C4.5 7.4 5.4 6.5 6.5 6.5H8.6L10 4.8H14L15.4 6.5H17.5C18.6 6.5 19.5 7.4 19.5 8.5V17C19.5 18.1 18.6 19 17.5 19H6.5C5.4 19 4.5 18.1 4.5 17V8.5Z"
            fill="currentColor"
            fillOpacity="0.15"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <circle cx="12" cy="12.6" r="3.1" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      );

    case 'crown':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M4.2 16.5L5.8 7.8L10 11.4L12 5.6L14 11.4L18.2 7.8L19.8 16.5H4.2Z"
            fill="currentColor"
            fillOpacity="0.18"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path
            d="M5.2 19.2H18.8"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'pen':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M15.8 4.4L19.6 8.2L9.4 18.4L4.6 19.4L5.6 14.6L15.8 4.4Z"
            fill="currentColor"
            fillOpacity="0.15"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path
            d="M13.4 6.8L17.2 10.6"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'award':
    default:
      return <OnewallMilestoneCrest className={className} />;
  }
}
