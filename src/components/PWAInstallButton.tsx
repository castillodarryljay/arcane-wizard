import { useState } from 'react';
import { Download, WifiOff } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        aria-label="Install Arcane Gesture offline app"
        className={`flex cursor-pointer items-center gap-1.5 rounded border transition-colors ${
          compact ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2 text-xs font-medium'
        }`}
        style={{
          borderColor: 'rgba(233, 196, 106, 0.55)',
          background: 'rgba(32, 18, 60, 0.88)',
          color: 'var(--gold)',
        }}
      >
        <Download size={14} />
        <span>Install Offline</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`flex cursor-pointer items-center gap-1.5 rounded border transition-colors ${
            compact ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2 text-xs font-medium'
          }`}
          style={{
            borderColor: 'rgba(233, 196, 106, 0.45)',
            background: 'rgba(32, 18, 60, 0.85)',
            color: 'var(--gold)',
          }}
        >
          <Download size={14} />
          <span>Install on iOS</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            style={{ background: 'rgba(10, 5, 19, 0.9)' }}
            role="dialog"
            aria-modal="true"
          >
            <div
              className="w-full max-w-sm rounded-lg border p-5 text-center shadow-2xl"
              style={{ background: 'var(--surface-strong)', borderColor: 'rgba(233,196,106,0.5)' }}
            >
              <h3 className="text-lg uppercase tracking-wider" style={{ color: 'var(--gold)' }}>
                Install on iPhone / iPad
              </h3>
              <p className="mt-3 text-sm leading-relaxed" style={{ color: 'var(--text-dim)' }}>
                1. Tap <strong style={{ color: 'var(--text)' }}>Share</strong> in Safari&apos;s toolbar.<br />
                2. Tap <strong style={{ color: 'var(--text)' }}>Add to Home Screen</strong> to play offline anytime.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full cursor-pointer rounded border py-2 text-sm font-medium"
                style={{ borderColor: 'var(--gold)', background: 'rgba(110,68,198,0.75)', color: '#fff' }}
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
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      className="fixed bottom-3 left-3 z-40 flex items-center gap-2 rounded border px-3 py-1.5 text-xs font-medium shadow-lg"
      style={{
        background: 'rgba(62, 34, 14, 0.92)',
        borderColor: 'rgba(255, 196, 98, 0.7)',
        color: '#ffe2ad',
      }}
      role="status"
    >
      <WifiOff size={13} />
      <span>Offline Mode — Cached locally</span>
    </div>
  );
}
