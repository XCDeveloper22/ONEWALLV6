import { useEffect, useRef, useState } from 'react';
import { useGovernanceState } from '../services/moderationService';

declare global {
  interface Window {
    adsbygoogle?: Record<string, unknown>[];
  }
}

export interface AdSenseUnitProps {
  adClient?: string;
  adSlot?: string;
  adFormat?: 'auto' | 'rectangle' | 'horizontal' | 'vertical' | 'fluid';
  fullWidthResponsive?: boolean;
  isDarkSurface?: boolean;
  className?: string;
  label?: string;
}

const DEFAULT_AD_CLIENT = 'ca-pub-3254626386978617';
const DEFAULT_AD_SLOT = '7983765248';

function ensureAdSenseScript(adClient: string): void {
  if (typeof document === 'undefined') return;
  const existing = document.querySelector<HTMLScriptElement>(
    'script[src*="pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"]',
  );
  if (existing) return;

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(adClient)}`;
  script.crossOrigin = 'anonymous';
  document.head.appendChild(script);
}

export function AdSenseUnit({
  adClient = DEFAULT_AD_CLIENT,
  adSlot = DEFAULT_AD_SLOT,
  adFormat = 'auto',
  fullWidthResponsive = true,
  isDarkSurface = false,
  className = '',
  label = 'Sponsored',
}: AdSenseUnitProps) {
  const governance = useGovernanceState(false);
  const adsEnabled = governance.featureFlags.adsEnabled;
  const insRef = useRef<HTMLModElement | null>(null);
  const pushedRef = useRef(false);
  const [isUnfilled, setIsUnfilled] = useState(false);

  useEffect(() => {
    if (!adsEnabled) return;
    const ins = insRef.current;
    if (!ins || typeof window === 'undefined') return;

    ensureAdSenseScript(adClient);

    const statusObserver = new MutationObserver(() => {
      if (ins.getAttribute('data-ad-status') === 'unfilled') {
        setIsUnfilled(true);
      } else if (ins.getAttribute('data-ad-status') === 'filled') {
        setIsUnfilled(false);
      }
    });
    statusObserver.observe(ins, {
      attributes: true,
      attributeFilter: ['data-ad-status'],
    });

    const tryPush = () => {
      if (pushedRef.current) return true;
      if (ins.getAttribute('data-adsbygoogle-status')) {
        pushedRef.current = true;
        return true;
      }
      if (ins.offsetWidth <= 0) return false;

      pushedRef.current = true;
      try {
        (window.adsbygoogle = window.adsbygoogle || []).push({});
      } catch {
        // Ignore duplicate push or blocked ad script errors gracefully
      }
      return true;
    };

    if (tryPush()) {
      return () => {
        statusObserver.disconnect();
      };
    }

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        if (tryPush()) {
          resizeObserver?.disconnect();
        }
      });
      resizeObserver.observe(ins);
    }

    const rafId = window.requestAnimationFrame(() => {
      tryPush();
    });

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      statusObserver.disconnect();
    };
  }, [adClient, adSlot, adsEnabled]);

  if (!adsEnabled || isUnfilled) {
    return null;
  }

  return (
    <aside
      aria-label="Advertisement"
      className={`rounded-2xl p-3 overflow-hidden transition-colors ${
        isDarkSurface
          ? 'bg-[#161221]/85 backdrop-blur-xl border border-[#2C233F] shadow-sm'
          : 'glass-surface'
      } ${className}`}
    >
      <div className="flex items-center justify-between gap-2 px-1 pb-2">
        <span
          className={`text-[10px] font-bold uppercase tracking-wider ${
            isDarkSurface ? 'text-zinc-400' : 'text-[#7A626A] dark:text-zinc-400'
          }`}
        >
          {label}
        </span>
      </div>
      <div className="w-full overflow-hidden rounded-xl">
        <ins
          ref={insRef}
          className="adsbygoogle block w-full min-h-[100px]"
          data-ad-client={adClient}
          data-ad-slot={adSlot}
          data-ad-format={adFormat}
          data-full-width-responsive={fullWidthResponsive ? 'true' : 'false'}
        />
      </div>
    </aside>
  );
}
