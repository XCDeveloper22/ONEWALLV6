import { ExternalLink } from 'lucide-react';
import type { MouseEvent } from 'react';
import { DISCORD_SERVER_URL, FACEBOOK_PAGE_URL } from '../lib/identity';
import { useGovernanceState } from '../services/moderationService';
import { OnewallLogo } from './OnewallLogo';

interface PublicSiteFooterProps {
  onNavigate?: (path: string) => void;
  className?: string;
}

interface FooterGroup {
  title: string;
  links: ReadonlyArray<{
    href: string;
    label: string;
    external?: boolean;
  }>;
}

const FOOTER_GROUPS: ReadonlyArray<FooterGroup> = [
  {
    title: 'Platform',
    links: [
      { href: '/', label: 'Home' },
      { href: '/about', label: 'About OneWall' },
      { href: '/status', label: 'System Status' },
    ],
  },
  {
    title: 'Account',
    links: [
      { href: '/login', label: 'Log in to OneWall' },
      { href: '/signup', label: 'Create account' },
      { href: '/help', label: 'Help Center' },
    ],
  },
  {
    title: 'Policies',
    links: [
      { href: '/guidelines', label: 'Community Guidelines' },
      { href: '/terms', label: 'Terms of Service' },
      { href: '/privacy', label: 'Privacy Policy' },
    ],
  },
  {
    title: 'Connect',
    links: [
      { href: '/contact', label: 'Contact OneWall' },
      { href: DISCORD_SERVER_URL, label: 'Discord Community', external: true },
      { href: FACEBOOK_PAGE_URL, label: 'Facebook Page', external: true },
    ],
  },
];

export function PublicSiteFooter({ onNavigate, className = '' }: PublicSiteFooterProps) {
  const governance = useGovernanceState(false);
  const customFooterNote = governance.siteBranding.footerNote?.trim();

  const handleInternalClick = (event: MouseEvent<HTMLAnchorElement>, href: string) => {
    if (
      !onNavigate ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      event.button !== 0
    ) {
      return;
    }
    event.preventDefault();
    onNavigate(href);
  };

  return (
    <footer
      className={`border-t border-black/[0.08] dark:border-white/[0.08] pt-8 pb-10 text-[#5C434B] dark:text-zinc-400 ${className}`}
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10">
        <div className="lg:col-span-4 space-y-2.5">
          <a
            href="/"
            onClick={(e) => handleInternalClick(e, '/')}
            className="inline-flex items-center focus:outline-none"
          >
            <OnewallLogo size="sm" />
          </a>
          <p className="text-xs leading-relaxed text-[#5C434B] dark:text-zinc-400 max-w-[34ch]">
            {customFooterNote || 'A social platform and digital community built for college students.'}
          </p>
        </div>

        <nav
          aria-label="Footer navigation"
          className="lg:col-span-8 grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-6"
        >
          {FOOTER_GROUPS.map((group) => (
            <div key={group.title} className="space-y-2.5 min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#1C1014] dark:text-zinc-200">
                {group.title}
              </p>
              <ul className="space-y-2 text-xs">
                {group.links.map((link) => (
                  <li key={link.href}>
                    {link.external ? (
                      <a
                        href={link.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#5C434B] dark:text-zinc-400 hover:text-[#1C1014] dark:hover:text-white hover:underline underline-offset-4 transition-colors"
                      >
                        <span>{link.label}</span>
                        <ExternalLink className="w-3 h-3 opacity-70 shrink-0" aria-hidden="true" />
                      </a>
                    ) : (
                      <a
                        href={link.href}
                        onClick={(e) => handleInternalClick(e, link.href)}
                        className="inline-block text-[#5C434B] dark:text-zinc-400 hover:text-[#1C1014] dark:hover:text-white hover:underline underline-offset-4 transition-colors"
                      >
                        {link.label}
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </div>

      <div className="mt-8 pt-5 border-t border-black/[0.06] dark:border-white/[0.07] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-[11px] text-[#6B5058] dark:text-zinc-500">
        <p>&copy; {new Date().getFullYear()} OneWall. All rights reserved.</p>
        <p>onewall.online &middot; Student Community Network</p>
      </div>
    </footer>
  );
}
