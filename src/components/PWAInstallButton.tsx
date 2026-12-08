import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="flex items-center gap-1.5 rounded-[var(--radius)] bg-[var(--surface)] px-3 py-1.5 text-[12px] font-medium text-[var(--text-muted)] transition-colors duration-[var(--duration-feedback)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
      >
        <Download className="h-3.5 w-3.5" />
        <span>Install app</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="flex items-center gap-1.5 rounded-[var(--radius)] bg-[var(--surface)] px-3 py-1.5 text-[12px] font-medium text-[var(--text-muted)] transition-colors duration-[var(--duration-feedback)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Install on iOS</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg)]/85 p-4">
            <div className="w-full max-w-sm rounded-[var(--radius)] bg-[var(--surface)] p-6 text-[var(--text)]">
              <h3 className="text-[16px] font-medium">Install Sakura</h3>
              <p className="mt-2 text-[14px] leading-relaxed text-[var(--text-muted)]">
                1. Tap the Share button in Safari.
                <br />
                2. Tap Add to Home Screen.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full rounded-[var(--radius)] bg-[var(--text)] py-2 text-[14px] font-medium text-[var(--bg)]"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 rounded-[var(--radius)] bg-[var(--surface)] px-3.5 py-2 text-[12px] text-[var(--text-muted)]">
      Offline · Saved locally
    </div>
  );
};
