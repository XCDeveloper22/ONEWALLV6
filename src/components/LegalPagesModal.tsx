import { ExternalLink, Info, Shield, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { FACEBOOK_PAGE_URL } from '../lib/identity';

export type LegalAndAboutTab =
  | 'about'
  | 'terms'
  | 'privacy'
  | 'guidelines'
  | 'cookies';

interface LegalPagesModalProps {
  isOpen: boolean;
  initialTab?: LegalAndAboutTab;
  onClose: () => void;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

const ONEWALL_VALUES: ReadonlyArray<{ title: string; description: string }> = [
  {
    title: 'Expression',
    description:
      'Everyone should have the opportunity to share their thoughts and ideas.',
  },
  {
    title: 'Community',
    description:
      'A platform becomes meaningful through the people who participate in it.',
  },
  {
    title: 'Respect',
    description:
      'Freedom of expression comes with responsibility toward others.',
  },
  {
    title: 'Privacy',
    description:
      'Users deserve consideration, transparency, and responsible handling of their information.',
  },
  {
    title: 'Growth',
    description:
      'OneWall is an evolving project built through continuous improvement.',
  },
];

export function LegalPagesModal({
  isOpen,
  initialTab = 'about',
  onClose,
}: LegalPagesModalProps) {
  const [activeTab, setActiveTab] = useState<LegalAndAboutTab>(initialTab);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <motion.div
        key="legal-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 z-50 bg-[#1C1014]/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
        role="dialog"
        aria-modal="true"
        aria-labelledby="legal-modal-title"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 8 }}
          transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-2xl max-h-[88vh] flex flex-col bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 text-[#1C1014] dark:text-zinc-100 rounded-2xl shadow-2xl overflow-hidden"
        >
          {/* Header */}
          <div className="shrink-0 px-5 py-4 bg-gradient-to-r from-[#4C0519] via-[#7B1113] to-[#9F1239] text-white flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              {activeTab === 'about' ? (
                <Info className="w-5 h-5 text-rose-200" aria-hidden="true" />
              ) : (
                <Shield className="w-5 h-5 text-rose-200" aria-hidden="true" />
              )}
              <h2 id="legal-modal-title" className="font-serif text-lg font-semibold">
                {activeTab === 'about' ? 'About OneWall' : 'About & Policy Center'}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close center"
              className="w-9 h-9 rounded-lg hover:bg-white/15 flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {/* Tab Navigation */}
          <div className="shrink-0 px-4 py-2.5 bg-[#F7EFF2] dark:bg-zinc-950 border-b border-[#E7D5DA] dark:border-zinc-800 flex items-center gap-1.5 overflow-x-auto">
            {(
              [
                { id: 'about', label: 'About OneWall' },
                { id: 'terms', label: 'Terms of Service' },
                { id: 'privacy', label: 'Privacy Policy' },
                { id: 'guidelines', label: 'Community Guidelines' },
                { id: 'cookies', label: 'Cookie Policy' },
              ] as const
            ).map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3.5 py-1.5 min-h-[36px] text-xs font-bold rounded-xl transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#881337] text-white shadow-xs'
                      : 'bg-white dark:bg-zinc-900 text-[#5C434B] dark:text-zinc-300 border border-[#E7D5DA] dark:border-zinc-800 hover:text-[#1C1014] dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Content Area */}
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 text-sm text-[#2D141B] dark:text-zinc-300 space-y-5 leading-relaxed">
            {activeTab === 'about' && (
              <article className="space-y-6">
                <header className="p-5 rounded-2xl bg-[#FCF9FA] dark:bg-zinc-950/70 border border-[#E7D5DA] dark:border-zinc-800 space-y-2.5">
                  <div className="flex items-center gap-3">
                    <img
                      src="/onewallnewlogo.png?v=6"
                      alt="OneWall"
                      className="w-10 h-10 rounded-xl object-contain shrink-0"
                    />
                    <div>
                      <h3 className="font-serif text-xl sm:text-2xl font-bold text-[#1C1014] dark:text-zinc-100 leading-tight">
                        About OneWall
                      </h3>
                      <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        A wall for every voice.
                      </p>
                    </div>
                  </div>
                  <p className="pt-1">
                    OneWall is a student-centered online community designed to give students a space to share thoughts, experiences, ideas, questions, and stories. It is built around the idea that every voice deserves a place to be heard.
                  </p>
                  <p>
                    Whether it&apos;s sharing an opinion, expressing what&apos;s on your mind, connecting with others, or simply reading what people have to say, OneWall brings conversations together in one community-driven space.
                  </p>
                </header>

                <section className="space-y-2">
                  <h4 className="font-serif text-lg font-bold text-[#1C1014] dark:text-zinc-100">
                    Our Mission
                  </h4>
                  <p>
                    Our mission is to create an accessible, welcoming, and engaging digital space where students can express themselves, connect with others, and share ideas freely and responsibly.
                  </p>
                  <p>
                    We believe that meaningful conversations, shared experiences, and diverse perspectives can help build stronger communities.
                  </p>
                </section>

                <section className="space-y-2.5">
                  <h4 className="font-serif text-lg font-bold text-[#1C1014] dark:text-zinc-100">
                    Our Purpose
                  </h4>
                  <p>
                    OneWall was created to make online expression and student interaction simpler and more accessible. It aims to provide a platform where students can:
                  </p>
                  <ul className="list-disc pl-5 space-y-1.5">
                    <li>Express thoughts and opinions.</li>
                    <li>Share experiences and ideas.</li>
                    <li>Engage in conversations.</li>
                    <li>Connect through shared interests and perspectives.</li>
                    <li>Participate in a community while respecting others.</li>
                  </ul>
                  <p className="font-medium text-[#1C1014] dark:text-zinc-100">
                    OneWall is not just about posting. It is about creating a space for expression, connection, and community.
                  </p>
                </section>

                <section className="p-4 sm:p-5 rounded-2xl bg-[#FCF9FA] dark:bg-zinc-950/70 border border-[#E7D5DA] dark:border-zinc-800 space-y-2.5">
                  <h4 className="font-serif text-lg font-bold text-[#1C1014] dark:text-zinc-100">
                    The Creator
                  </h4>
                  <div>
                    <p className="text-base font-bold text-[#1C1014] dark:text-zinc-100">
                      XCDevs
                    </p>
                    <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                      Founder and Developer of OneWall
                    </p>
                  </div>
                  <p>
                    OneWall was conceptualized and developed by XCDevs, a student and creative developer passionate about technology, digital creativity, and building useful online experiences.
                  </p>
                  <p>
                    The platform was created as an independent project with the goal of bringing people together through a simple, accessible, and community-driven website.
                  </p>
                  <p>
                    From its concept and design to its features and development, OneWall continues to evolve through experimentation, learning, and improvement.
                  </p>
                </section>

                <section className="p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-[#1877F2]/10 via-[#1877F2]/5 to-transparent border border-[#1877F2]/30 space-y-2.5">
                  <h4 className="font-serif text-lg font-bold text-[#1C1014] dark:text-zinc-100 flex items-center gap-2">
                    <span className="w-8 h-8 rounded-full bg-[#1877F2] text-white flex items-center justify-center font-bold text-sm">f</span>
                    <span>Official Facebook Page</span>
                  </h4>
                  <p>
                    Connect with us and join our growing community updates on our official Facebook page.
                  </p>
                  <a
                    href={FACEBOOK_PAGE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#1877F2] hover:bg-[#166fe5] text-white font-bold text-xs shadow-md transition-colors cursor-pointer"
                  >
                    <span>Visit Onewall Community on Facebook</span>
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                </section>

                <section className="space-y-3">
                  <h4 className="font-serif text-lg font-bold text-[#1C1014] dark:text-zinc-100">
                    Our Values
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {ONEWALL_VALUES.map((val) => (
                      <div
                        key={val.title}
                        className="p-3.5 rounded-xl bg-[#FCF9FA] dark:bg-zinc-950/70 border border-[#E7D5DA] dark:border-zinc-800 space-y-1"
                      >
                        <p className="text-sm font-bold text-[#1C1014] dark:text-zinc-100">
                          {val.title}
                        </p>
                        <p className="text-xs sm:text-sm text-[#4A353C] dark:text-zinc-300 leading-relaxed">
                          {val.description}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="space-y-2 pt-2 border-t border-[#EFE2E6] dark:border-zinc-800">
                  <h4 className="font-serif text-lg font-bold text-[#1C1014] dark:text-zinc-100">
                    A Community Built Together
                  </h4>
                  <p>
                    OneWall is continuously evolving. New features, improvements, and ideas are part of its journey as it grows into a more useful and engaging community platform.
                  </p>
                  <p>Thank you for being part of OneWall.</p>
                  <div className="pt-2">
                    <p className="font-bold text-[#1C1014] dark:text-zinc-100">OneWall</p>
                    <p className="text-xs italic text-[#6F545D] dark:text-zinc-400">
                      A wall for every voice.
                    </p>
                  </div>
                </section>
              </article>
            )}

            {activeTab === 'terms' && (
              <div className="space-y-4">
                <h3 className="font-serif text-xl font-bold text-[#1C1014] dark:text-zinc-100">
                  ONEWALL Terms of Service
                </h3>
                <p className="text-xs font-mono text-[#6F545D] dark:text-zinc-400">
                  Last updated: November 2026
                </p>
                <p>
                  Welcome to <strong>ONEWALL</strong>. By accessing or using our website, web app, real-time world chat, community feed, marketplace, and private messaging, you agree to be bound by these Terms of Service.
                </p>
                <h4 className="font-bold text-[#1C1014] dark:text-zinc-100 pt-2">
                  1. User Accounts &amp; Conduct
                </h4>
                <p>
                  You are responsible for your account activity, profile information, and any content you post to ONEWALL. You agree not to post harmful, abusive, harassing, or illegal material.
                </p>
                <h4 className="font-bold text-[#1C1014] dark:text-zinc-100 pt-2">
                  2. Community Standards
                </h4>
                <p>
                  ONEWALL is designed as a welcoming student and community hub. Respect your peers across all public feeds, chat rooms, and private messaging channels.
                </p>
                <h4 className="font-bold text-[#1C1014] dark:text-zinc-100 pt-2">
                  3. Intellectual Property &amp; Media
                </h4>
                <p>
                  Any photos, documents, or media uploaded to your profile or feed posts remain your property. You grant ONEWALL the necessary license to display and transmit your content within the platform.
                </p>
              </div>
            )}

            {activeTab === 'privacy' && (
              <div className="space-y-4">
                <h3 className="font-serif text-xl font-bold text-[#1C1014] dark:text-zinc-100">
                  ONEWALL Privacy Policy
                </h3>
                <p className="text-xs font-mono text-[#6F545D] dark:text-zinc-400">
                  Last updated: November 2026
                </p>
                <p>
                  Your privacy is important to us. This Privacy Policy outlines how ONEWALL collects, uses, and safeguards your information.
                </p>
                <h4 className="font-bold text-[#1C1014] dark:text-zinc-100 pt-2">
                  1. Information We Collect
                </h4>
                <p>
                  We collect account credentials (such as email and display name via Supabase Auth), profile customizations, uploaded media, direct messages, and real-time presence indicators.
                </p>
                <h4 className="font-bold text-[#1C1014] dark:text-zinc-100 pt-2">
                  2. How We Use Data
                </h4>
                <p>
                  Data is used solely to provide core platform features—such as synchronizing world chat, delivering direct messages, displaying online presence, and delivering private voice and video calls.
                </p>
                <h4 className="font-bold text-[#1C1014] dark:text-zinc-100 pt-2">
                  3. Data Security
                </h4>
                <p>
                  All database operations are secured via Supabase Row Level Security (RLS) policies and encrypted HTTPS transit.
                </p>
              </div>
            )}

            {activeTab === 'guidelines' && (
              <div className="space-y-4">
                <h3 className="font-serif text-xl font-bold text-[#1C1014] dark:text-zinc-100">
                  ONEWALL Community Guidelines
                </h3>
                <p className="text-xs font-mono text-[#6F545D] dark:text-zinc-400">
                  Last updated: November 2026
                </p>
                <p>
                  ONEWALL thrives on positive, constructive interaction. Please adhere to these simple standards:
                </p>
                <ul className="list-disc pl-5 space-y-2">
                  <li>
                    <strong>Be Respectful:</strong> Treat every member with dignity in comments, DMs, confessions, and polls.
                  </li>
                  <li>
                    <strong>No Spam or Abuse:</strong> Do not flood world chat or marketplace listings with repetitive or unsolicited promotions.
                  </li>
                  <li>
                    <strong>Authentic Profiles:</strong> Maintain a respectful display name and profile representation.
                  </li>
                  <li>
                    <strong>Report Violations:</strong> Administrators monitor and moderate the community wall to keep ONEWALL safe.
                  </li>
                </ul>
              </div>
            )}

            {activeTab === 'cookies' && (
              <div className="space-y-4">
                <h3 className="font-serif text-xl font-bold text-[#1C1014] dark:text-zinc-100">
                  ONEWALL Cookie Policy
                </h3>
                <p className="text-xs font-mono text-[#6F545D] dark:text-zinc-400">
                  Last updated: November 2026
                </p>
                <p>
                  ONEWALL uses essential browser local storage and session cookies to maintain your authentication state, remember your active space preferences, and store sound settings.
                </p>
                <h4 className="font-bold text-[#1C1014] dark:text-zinc-100 pt-2">
                  Essential Storage Only
                </h4>
                <p>
                  We do not use intrusive third-party tracking cookies or advertising pixels. All stored keys are strictly dedicated to your ONEWALL session experience.
                </p>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="shrink-0 px-5 py-3 bg-[#F7EFF2] dark:bg-zinc-950 border-t border-[#E7D5DA] dark:border-zinc-800 flex items-center justify-between text-xs text-[#6F545D] dark:text-zinc-400">
            <span>ONEWALL · A wall for every voice</span>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 rounded-xl bg-[#881337] hover:bg-[#9F1239] text-white font-bold cursor-pointer transition-colors"
            >
              Got it
            </button>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
