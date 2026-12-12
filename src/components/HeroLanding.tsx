import React, { useEffect, useState } from 'react';
import { Menu, X } from 'lucide-react';
import type { UserProfile } from '../types/kanji.ts';

interface HeroLandingProps {
  user: UserProfile | null;
  authLoading: boolean;
  onEnterStudio: () => void;
  onSignInGoogle: () => void;
  onSignOut: () => void;
  onOpenKana: () => void;
  onOpenStatistics: () => void;
  onOpenSettings: () => void;
}

export const HeroLanding: React.FC<HeroLandingProps> = ({
  user,
  authLoading,
  onEnterStudio,
  onSignInGoogle,
  onSignOut,
  onOpenKana,
  onOpenStatistics,
  onOpenSettings,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  return (
    <div className="relative min-h-screen w-full overflow-hidden text-[var(--text)]">
      {/* Full-visibility cherry blossom artwork on the landing screen */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      >
        <img
          src="/assets/aistudio/sakura_outline_topright_1791579194144_aba284c4.jpg"
          alt=""
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover object-right-top opacity-90 mix-blend-lighten"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(90deg, rgba(11,11,12,0.88) 0%, rgba(11,11,12,0.52) 38%, rgba(11,11,12,0) 68%)',
          }}
        />
      </div>

      {/* Top Bar: High-contrast frosted menu button on top-right */}
      <header className="relative z-10 mx-auto flex max-w-[1200px] items-center justify-end px-6 pt-7 md:px-14">
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          aria-label="Open menu"
          aria-expanded={menuOpen}
          className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-[var(--radius)] border border-[var(--line-strong)] bg-[#0B0B0C]/85 px-3.5 text-[14px] font-medium text-[var(--text)] shadow-[0_2px_14px_rgba(0,0,0,0.7)] backdrop-blur-md transition-colors duration-[var(--duration-feedback)] hover:border-[var(--accent)] hover:bg-[var(--surface-2)]/95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
        >
          <Menu className="h-4 w-4 shrink-0" strokeWidth={2} />
          <span>Menu</span>
        </button>
      </header>

      {/* Frosted Slide-over Sidebar Menu from the Right (#0a0909 at 50% opacity) with smooth open/close transition */}
      <div
        aria-hidden={!menuOpen}
        className={`fixed inset-0 z-50 flex justify-end transition-opacity duration-300 ease-out ${
          menuOpen ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
        }`}
      >
        <button
          type="button"
          tabIndex={menuOpen ? 0 : -1}
          aria-label="Close menu"
          onClick={() => setMenuOpen(false)}
          className="fixed inset-0 transition-opacity duration-300 ease-out"
          style={{ backgroundColor: 'rgba(10, 9, 9, 0.12)' }}
        />

        <aside
          aria-label="Navigation menu"
          className={`relative z-10 flex h-full w-72 max-w-[85vw] flex-col justify-between border-l border-[#2A2A2E] px-7 py-7 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
            menuOpen ? 'translate-x-0' : 'translate-x-full'
          }`}
          style={{
            backgroundColor: 'rgba(10, 9, 9, 0.5)',
            backdropFilter: 'blur(10px)',
            WebkitBackdropFilter: 'blur(10px)',
          }}
        >
          <div>
            <div className="flex items-center justify-end pb-4">
              <button
                type="button"
                tabIndex={menuOpen ? 0 : -1}
                onClick={() => setMenuOpen(false)}
                aria-label="Close menu"
                className="rounded-[var(--radius)] p-1.5 text-[#9B9790] transition-colors hover:bg-white/5 hover:text-[#D5D1C8]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav className="mt-2 flex flex-col gap-1 text-[17px]">
              <button
                type="button"
                tabIndex={menuOpen ? 0 : -1}
                onClick={() => {
                  setMenuOpen(false);
                  onEnterStudio();
                }}
                className="rounded-[var(--radius)] px-3 py-2.5 text-left text-[#A7A39B] transition-colors hover:bg-white/5 hover:text-[#DEDAD1]"
              >
                Open Dashboard
              </button>
              <button
                type="button"
                tabIndex={menuOpen ? 0 : -1}
                onClick={() => {
                  setMenuOpen(false);
                  onOpenKana();
                }}
                className="rounded-[var(--radius)] px-3 py-2.5 text-left text-[#A7A39B] transition-colors hover:bg-white/5 hover:text-[#DEDAD1]"
              >
                Kana
              </button>
              <a
                href="/kanji"
                tabIndex={menuOpen ? 0 : -1}
                className="rounded-[var(--radius)] px-3 py-2.5 text-left text-[#A7A39B] transition-colors hover:bg-white/5 hover:text-[#DEDAD1]"
              >
                Library
              </a>
              <button
                type="button"
                tabIndex={menuOpen ? 0 : -1}
                onClick={() => {
                  setMenuOpen(false);
                  onOpenStatistics();
                }}
                className="rounded-[var(--radius)] px-3 py-2.5 text-left text-[#A7A39B] transition-colors hover:bg-white/5 hover:text-[#DEDAD1]"
              >
                Statistics
              </button>
              <button
                type="button"
                tabIndex={menuOpen ? 0 : -1}
                onClick={() => {
                  setMenuOpen(false);
                  onOpenSettings();
                }}
                className="rounded-[var(--radius)] px-3 py-2.5 text-left text-[#A7A39B] transition-colors hover:bg-white/5 hover:text-[#DEDAD1]"
              >
                Settings
              </button>
            </nav>
          </div>

          <div className="border-t border-[#2A2A2E] pt-5">
            {user ? (
              <div className="space-y-3">
                <p className="truncate text-[13px] italic text-[#8C8982]">
                  {user.email}
                </p>
                <button
                  type="button"
                  tabIndex={menuOpen ? 0 : -1}
                  onClick={() => {
                    setMenuOpen(false);
                    onSignOut();
                  }}
                  className="w-full rounded-[var(--radius)] border border-[#38383E] px-4 py-2.5 text-[14px] italic text-[#A7A39B] transition-colors hover:bg-white/5 hover:text-[#DEDAD1]"
                >
                  Sign out
                </button>
              </div>
            ) : (
              <button
                type="button"
                tabIndex={menuOpen ? 0 : -1}
                disabled={authLoading}
                onClick={() => {
                  setMenuOpen(false);
                  onSignInGoogle();
                }}
                className="w-full rounded-[var(--radius)] border border-[var(--accent)] bg-[var(--accent)] px-4 py-2.5 text-[14px] font-medium text-[var(--bg)] transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {authLoading ? 'Signing in...' : 'Sign in with Google'}
              </button>
            )}
          </div>
        </aside>
      </div>

      {/* Landing Hero: Wordmark & clean actions with unobstructed blossom background */}
      <main className="relative z-10 mx-auto flex min-h-[calc(100vh-80px)] max-w-[1200px] items-center px-6 py-12 md:px-14">
        <div className="max-w-[420px]">
          <div className="flex items-center gap-4">
            <span className="sakura-seal" aria-hidden="true">
              桜
            </span>
            <h1 className="font-wordmark text-[88px] font-normal leading-none text-[var(--text)]">
              Sakura
            </h1>
          </div>

          <p className="mt-5 text-[20px] italic font-normal text-[var(--text-muted)]">
            One kanji at a time.
          </p>

          <div className="mt-10 flex flex-col gap-3 sm:max-w-[320px]">
            <button
              type="button"
              onClick={onEnterStudio}
              className="flex w-full items-center justify-center rounded-[var(--radius)] border border-[var(--accent)] bg-[var(--accent)] px-5 py-3.5 text-[17px] font-medium text-[var(--bg)] transition-opacity duration-[var(--duration-feedback)] hover:opacity-90"
            >
              {user ? 'Open Dashboard' : 'Try Sakura'}
            </button>

            {user ? (
              <button
                type="button"
                onClick={onOpenKana}
                className="flex w-full items-center justify-center rounded-[var(--radius)] border border-[var(--line-strong)] bg-[var(--bg)]/60 px-5 py-3.5 text-[17px] font-normal text-[var(--text)] transition-colors duration-[var(--duration-feedback)] hover:bg-[var(--surface-2)]"
              >
                Practice Kana
              </button>
            ) : (
              <button
                type="button"
                onClick={onSignInGoogle}
                disabled={authLoading}
                className="flex w-full items-center justify-center rounded-[var(--radius)] border border-[var(--line-strong)] bg-[var(--bg)]/60 px-5 py-3.5 text-[17px] font-normal text-[var(--text)] transition-colors duration-[var(--duration-feedback)] hover:bg-[var(--surface-2)] disabled:opacity-50"
              >
                {authLoading ? 'Signing in...' : 'Sign in with Google'}
              </button>
            )}

            <a
              href="/kanji"
              className="mt-2 inline-block text-[14px] italic text-[var(--text-muted)] underline-offset-4 hover:text-[var(--text)] hover:underline"
            >
              Browse over 2,000 kanji →
            </a>
          </div>
        </div>
      </main>
    </div>
  );
};