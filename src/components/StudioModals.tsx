import React, { useState } from 'react';
import {
  Download,
  ExternalLink,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import type { SkillRecord } from '../lib/fsrsEngine.ts';
import type {
  EntitlementData,
  KanjiItem,
  ReviewLogItem,
  UserProfile,
  UserSettingsData,
} from '../types/kanji.ts';

interface UpgradeModalProps {
  open: boolean;
  user: UserProfile | null;
  entitlement: EntitlementData;
  onClose: () => void;
  onSignIn: () => void;
  onCheckout: (plan: 'monthly' | 'lifetime') => Promise<string | void>;
  onOpenPortal: () => Promise<void>;
}

export const UpgradeModal: React.FC<UpgradeModalProps> = ({
  open,
  user,
  entitlement,
  onClose,
  onSignIn,
  onCheckout,
  onOpenPortal,
}) => {
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fallbackCheckoutUrl, setFallbackCheckoutUrl] = useState<string | null>(null);

  if (!open) return null;

  const isPaid =
    entitlement.tier === 'active_monthly' || entitlement.tier === 'lifetime';

  const triggerCheckout = async (plan: 'monthly' | 'lifetime') => {
    setErrorMsg(null);
    setFallbackCheckoutUrl(null);
    setBusy(true);
    try {
      const manualUrl = await onCheckout(plan);
      if (typeof manualUrl === 'string' && manualUrl.startsWith('https://')) {
        setFallbackCheckoutUrl(manualUrl);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Checkout unavailable.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg)]/85 p-4">
      <div className="w-full max-w-lg rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] p-6 text-[var(--text)]">
        <div className="flex items-center justify-between">
          <h3 className="text-[20px] font-medium text-[var(--text)]">
            Studio pass (N4–N1)
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-[var(--radius)] p-1.5 text-[var(--text-muted)] transition-colors duration-[var(--duration-feedback)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mt-2 text-[14px] italic text-[var(--text-muted)]">
          N5 is completely free! Unlock N4–N1 kanji, handwriting, and vocabulary.
        </p>

        {!user ? (
          <div className="mt-6 rounded-[var(--radius)] bg-[var(--bg)] p-4">
            <p className="text-[14px] text-[var(--text-muted)]">
              Sign in with Google first
            </p>
            <button
              type="button"
              onClick={onSignIn}
              className="mt-3 rounded-[var(--radius)] border border-[var(--line-strong)] px-4 py-2 text-[14px] font-medium text-[var(--text)] transition-colors hover:bg-[var(--surface-2)]"
            >
              Sign in with Google
            </button>
          </div>
        ) : isPaid ? (
          <div className="mt-6 rounded-[var(--radius)] bg-[var(--bg)] p-4">
            <p className="text-[14px] font-medium text-[var(--accent)]">
              Active: {entitlement.tier === 'lifetime' ? 'Lifetime' : 'Monthly (£4/mo)'}
            </p>
            {entitlement.stripeCustomerId && (
              <button
                type="button"
                onClick={onOpenPortal}
                className="mt-3 flex items-center gap-1.5 rounded-[var(--radius)] border border-[var(--line-strong)] px-4 py-2 text-[14px] font-medium text-[var(--text)] hover:bg-[var(--surface-2)]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Manage billing</span>
              </button>
            )}
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => triggerCheckout('monthly')}
              className="rounded-[var(--radius)] border border-[var(--line)] bg-[var(--bg)] p-4 text-left transition-colors duration-[var(--duration-feedback)] hover:bg-[var(--surface-2)] disabled:opacity-50"
            >
              <p className="text-[14px] font-medium text-[var(--text)]">Monthly</p>
              <p className="mt-1 text-[20px] font-medium text-[var(--text)] tabular-nums">
                £4<span className="text-[14px] italic font-normal text-[var(--text-muted)]"> / mo</span>
              </p>
              <p className="mt-2 text-[14px] italic text-[var(--text-muted)]">Cancel anytime</p>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => triggerCheckout('lifetime')}
              className="rounded-[var(--radius)] border border-[var(--line-strong)] bg-[var(--surface-2)] p-4 text-left transition-opacity duration-[var(--duration-feedback)] hover:opacity-90 disabled:opacity-50"
            >
              <p className="text-[14px] font-medium text-[var(--text)]">Lifetime</p>
              <p className="mt-1 text-[20px] font-medium text-[var(--text)] tabular-nums">
                £25<span className="text-[14px] italic font-normal text-[var(--text-muted)]"> once</span>
              </p>
              <p className="mt-2 text-[14px] italic text-[var(--text-muted)]">All N4–N1 access</p>
            </button>
          </div>
        )}

        {fallbackCheckoutUrl && (
          <div className="mt-4 rounded-[var(--radius)] border border-[var(--line-strong)] bg-[var(--bg)] p-3">
            <a
              href={fallbackCheckoutUrl}
              target="_top"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-[var(--radius)] bg-[var(--accent)] px-4 py-2 text-[14px] font-medium text-[var(--bg)] transition-opacity hover:opacity-90"
            >
              <ExternalLink className="h-4 w-4" />
              <span>Continue to Stripe Checkout</span>
            </a>
          </div>
        )}

        {errorMsg && (
          <p className="mt-4 rounded-[var(--radius)] bg-[var(--bg)] px-3 py-2 text-[14px] text-[var(--error)]">
            {errorMsg}
          </p>
        )}

        <p className="mt-5 text-[14px] italic text-[var(--text-muted)]">
          JLPT levels follow curated community lists.
        </p>
      </div>
    </div>
  );
};

interface SettingsModalProps {
  open: boolean;
  initialTab?: 'statistics' | 'settings';
  user: UserProfile | null;
  kanjiList?: KanjiItem[];
  skills?: SkillRecord[];
  reviewLogs?: ReviewLogItem[];
  settings: UserSettingsData;
  onClose: () => void;
  onUpdateSettings: (patch: Partial<UserSettingsData>) => void;
  onExport: (format: 'json' | 'csv') => void;
  onDeleteAccount: () => Promise<void>;
}

export const ProgressDataModal: React.FC<SettingsModalProps> = ({
  open,
  user,
  settings,
  onClose,
  onUpdateSettings,
  onExport,
  onDeleteAccount,
}) => {
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (!open) return null;

  const currentHoldKey = (settings.drawHoldKey || 'd').slice(0, 1).toUpperCase();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg)]/85 p-4">
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] p-6 text-[var(--text)]">
        <div className="flex items-center justify-between border-b border-[var(--line)] pb-4">
          <h3 className="text-[20px] font-normal text-[var(--text)]">Settings</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-[var(--radius)] p-1.5 text-[var(--text-muted)] transition-colors duration-[var(--duration-feedback)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Study & Accessibility Settings */}
        <div className="mt-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--line)] pb-5">
            <div>
              <p className="text-[17px] font-normal text-[var(--text)]">
                Daily new kanji limit
              </p>
              <p className="mt-0.5 text-[14px] italic text-[var(--text-muted)]">
                Target pace for new characters per day
              </p>
            </div>
            <input
              type="number"
              min={1}
              max={50}
              value={settings.dailyNewLimit}
              onChange={(e) =>
                onUpdateSettings({
                  dailyNewLimit: Math.max(1, Math.min(50, Number(e.target.value) || 10)),
                })
              }
              aria-label="Daily new kanji limit"
              className="w-20 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--bg)] px-3 py-1.5 text-[17px] font-normal text-[var(--text)] tabular-nums"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--line)] pb-5">
            <div>
              <p className="text-[17px] font-normal text-[var(--text)]">
                Hold key to draw
              </p>
              <p className="mt-0.5 text-[14px] italic text-[var(--text-muted)]">
                Hold this letter key and move on the trackpad to draw strokes
              </p>
            </div>
            <input
              type="text"
              maxLength={1}
              value={currentHoldKey}
              aria-label="Hold key to draw"
              onChange={(e) => {
                const char = e.target.value.replace(/[^a-zA-Z]/g, '').slice(-1);
                if (char) {
                  onUpdateSettings({ drawHoldKey: char.toLowerCase() });
                }
              }}
              onKeyDown={(e) => {
                if (/^[a-zA-Z]$/.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) {
                  e.preventDefault();
                  onUpdateSettings({ drawHoldKey: e.key.toLowerCase() });
                }
              }}
              className="w-16 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--bg)] px-3 py-1.5 text-center text-[17px] font-normal uppercase text-[var(--text)]"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--line)] pb-5">
            <div>
              <p className="text-[17px] font-normal text-[var(--text)]">
                Audio pronunciation
              </p>
              <p className="mt-0.5 text-[14px] italic text-[var(--text-muted)]">
                Play Japanese spoken readings during lessons and reviews
              </p>
            </div>
            <button
              type="button"
              onClick={() => onUpdateSettings({ audioEnabled: !settings.audioEnabled })}
              className={`rounded-[var(--radius)] border px-4 py-1.5 text-[14px] font-medium transition-colors duration-[var(--duration-feedback)] ${
                settings.audioEnabled
                  ? 'border-[var(--accent)] text-[var(--accent)]'
                  : 'border-[var(--line-strong)] text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
            >
              {settings.audioEnabled ? 'On' : 'Off'}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--line)] pb-5">
            <div>
              <p className="text-[17px] font-normal text-[var(--text)]">
                Turn off canvas questions
              </p>
              <p className="mt-0.5 text-[14px] italic text-[var(--text-muted)]">
                Disable handwriting canvas exercises in lessons and reviews
              </p>
            </div>
            <button
              type="button"
              onClick={() => onUpdateSettings({ skipDrawing: !settings.skipDrawing })}
              className={`rounded-[var(--radius)] border px-4 py-1.5 text-[14px] font-medium transition-colors duration-[var(--duration-feedback)] ${
                settings.skipDrawing
                  ? 'border-[var(--accent)] text-[var(--accent)]'
                  : 'border-[var(--line-strong)] text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
            >
              {settings.skipDrawing ? 'On' : 'Off'}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--line)] pb-5">
            <div>
              <p className="text-[17px] font-normal text-[var(--text)]">
                Show furigana
              </p>
              <p className="mt-0.5 text-[14px] italic text-[var(--text-muted)]">
                Display kana readings over vocabulary words
              </p>
            </div>
            <button
              type="button"
              onClick={() => onUpdateSettings({ showFurigana: !settings.showFurigana })}
              className={`rounded-[var(--radius)] border px-4 py-1.5 text-[14px] font-medium transition-colors duration-[var(--duration-feedback)] ${
                settings.showFurigana
                  ? 'border-[var(--accent)] text-[var(--accent)]'
                  : 'border-[var(--line-strong)] text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
            >
              {settings.showFurigana ? 'On' : 'Off'}
            </button>
          </div>
        </div>

        {/* Export & Account Deletion */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 pt-2">
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => onExport('json')}
              className="flex items-center gap-1.5 rounded-[var(--radius)] border border-[var(--line-strong)] px-3.5 py-2 text-[14px] font-normal text-[var(--text)] hover:bg-[var(--surface-2)]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export JSON</span>
            </button>
            <button
              type="button"
              onClick={() => onExport('csv')}
              className="flex items-center gap-1.5 rounded-[var(--radius)] border border-[var(--line-strong)] px-3.5 py-2 text-[14px] font-normal text-[var(--text)] hover:bg-[var(--surface-2)]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export CSV</span>
            </button>
          </div>

          {user && !confirmDelete && (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="flex items-center gap-1.5 rounded-[var(--radius)] px-3.5 py-2 text-[14px] italic text-[var(--text-muted)] hover:text-[var(--error)]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Delete account</span>
            </button>
          )}

          {user && confirmDelete && (
            <div className="flex items-center gap-2">
              <span className="flex items-center gap-1 text-[14px] text-[var(--error)]">
                <ShieldAlert className="h-3.5 w-3.5" />
                Erase all data?
              </span>
              <button
                type="button"
                onClick={async () => {
                  await onDeleteAccount();
                  setConfirmDelete(false);
                }}
                className="rounded-[var(--radius)] bg-[var(--error)] px-3 py-1.5 text-[14px] font-medium text-[var(--text)]"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="rounded-[var(--radius)] px-3 py-1.5 text-[14px] text-[var(--text-muted)] hover:text-[var(--text)]"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
