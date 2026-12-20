import { SunMedium, Hand, CheckCircle2 } from 'lucide-react';

interface CalibrationOverlayProps {
  progress: {
    pct: number;
    moveDetected: boolean;
    castDetected: boolean;
    brightness: number;
    lowLight: boolean;
    hint: string;
  };
  leftHanded: boolean;
  onSkip: () => void;
  onCancel: () => void;
}

export function CalibrationOverlay({
  progress,
  leftHanded,
  onSkip,
  onCancel,
}: CalibrationOverlayProps) {
  const percent = Math.round(progress.pct * 100);

  return (
    <div
      className="fixed inset-0 z-20 flex items-center justify-center p-4"
      style={{ background: 'rgba(10, 5, 19, 0.78)' }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="cal-title"
    >
      <div
        className="w-full max-w-lg rounded-lg border p-6 text-center shadow-2xl"
        style={{
          background: 'var(--surface-strong)',
          borderColor: 'rgba(233, 196, 106, 0.5)',
        }}
      >
        <h2
          id="cal-title"
          className="text-2xl tracking-wider uppercase"
          style={{ color: 'var(--gold)' }}
        >
          Hand Calibration
        </h2>
        <p className="mt-2 text-sm" style={{ color: 'var(--text-dim)' }}>
          {progress.hint}
        </p>

        <div className="mt-5 grid grid-cols-2 gap-3">
          <div
            className="rounded border p-3"
            style={{
              borderColor: progress.moveDetected
                ? 'var(--gold)'
                : 'rgba(255,255,255,0.16)',
              background: progress.moveDetected
                ? 'rgba(233, 196, 106, 0.12)'
                : 'rgba(0,0,0,0.28)',
            }}
          >
            <div className="flex items-center justify-center gap-2 text-sm font-medium">
              {progress.moveDetected ? (
                <CheckCircle2 size={16} color="#e9c46a" />
              ) : (
                <Hand size={16} color="#e9c46a" />
              )}
              <span>{leftHanded ? 'Move (Right)' : 'Move (Left)'}</span>
            </div>
            <div className="mt-1 text-xs" style={{ color: 'var(--text-dim)' }}>
              {progress.moveDetected ? 'Open palm locked' : 'Show open palm'}
            </div>
          </div>

          <div
            className="rounded border p-3"
            style={{
              borderColor: progress.castDetected
                ? '#9ad1ff'
                : 'rgba(255,255,255,0.16)',
              background: progress.castDetected
                ? 'rgba(154, 209, 255, 0.12)'
                : 'rgba(0,0,0,0.28)',
            }}
          >
            <div className="flex items-center justify-center gap-2 text-sm font-medium">
              {progress.castDetected ? (
                <CheckCircle2 size={16} color="#9ad1ff" />
              ) : (
                <Hand size={16} color="#9ad1ff" />
              )}
              <span>{leftHanded ? 'Cast (Left)' : 'Cast (Right)'}</span>
            </div>
            <div className="mt-1 text-xs" style={{ color: 'var(--text-dim)' }}>
              {progress.castDetected ? 'Open palm locked' : 'Show open palm'}
            </div>
          </div>
        </div>

        <div className="mt-5">
          <div className="mb-1 flex justify-between text-xs uppercase tracking-wider" style={{ color: 'var(--text-dim)' }}>
            <span>Calibration Progress</span>
            <span className="tabular-nums">{percent}%</span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded border" style={{ borderColor: 'rgba(233,196,106,0.4)', background: 'rgba(0,0,0,0.45)' }}>
            <div
              className="h-full origin-left transition-transform duration-100"
              style={{
                background: 'var(--gold)',
                transform: `scaleX(${Math.max(0, Math.min(1, progress.pct))})`,
              }}
            />
          </div>
        </div>

        {progress.lowLight && (
          <div
            className="mt-4 flex items-center justify-center gap-2 rounded border px-3 py-2 text-xs"
            style={{
              borderColor: 'rgba(255, 190, 92, 0.65)',
              background: 'rgba(120, 62, 10, 0.35)',
              color: '#ffe0a3',
            }}
          >
            <SunMedium size={14} />
            <span>Low light detected — face a brighter light for smoother tracking.</span>
          </div>
        )}

        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={onSkip}
            className="cursor-pointer rounded border px-5 py-2 text-sm font-medium transition-colors"
            style={{
              borderColor: 'var(--gold)',
              background: 'rgba(123, 79, 216, 0.5)',
              color: 'var(--text)',
            }}
          >
            Skip to Duel
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="cursor-pointer rounded border px-5 py-2 text-sm transition-colors"
            style={{
              borderColor: 'rgba(233, 196, 106, 0.35)',
              background: 'rgba(0, 0, 0, 0.35)',
              color: 'var(--text-dim)',
            }}
          >
            Back
          </button>
        </div>
      </div>
    </div>
  );
}
