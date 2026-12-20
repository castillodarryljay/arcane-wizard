import { RefreshCw, X } from 'lucide-react';
import { formatPipLabel } from '../game/ui';
import type { CameraDeviceInfo, GameSettings, PipSize } from '../game/types';

interface SettingsModalProps {
  settings: GameSettings;
  cameras: CameraDeviceInfo[];
  onChange: (patch: Partial<GameSettings>) => void;
  onRefreshCameras: () => void;
  onRecalibrate: () => void;
  onClose: () => void;
}

const PIP_SIZES: PipSize[] = ['sm', 'md', 'lg', 'hidden'];

export function SettingsModal({
  settings,
  cameras,
  onChange,
  onRefreshCameras,
  onRecalibrate,
  onClose,
}: SettingsModalProps) {
  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4"
      style={{ background: 'rgba(10, 5, 19, 0.92)' }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
    >
      <div
        className="w-full max-w-md rounded-lg border p-6 shadow-2xl"
        style={{
          background: 'var(--surface-strong)',
          borderColor: 'rgba(233, 196, 106, 0.5)',
        }}
      >
        <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: 'rgba(233,196,106,0.2)' }}>
          <h2
            id="settings-title"
            className="text-xl tracking-wider uppercase"
            style={{ color: 'var(--gold)' }}
          >
            Settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="cursor-pointer rounded border p-1.5 transition-colors"
            style={{
              borderColor: 'rgba(233,196,106,0.3)',
              color: 'var(--text)',
              background: 'rgba(0,0,0,0.3)',
            }}
          >
            <X size={16} />
          </button>
        </div>

        <div className="mt-5 space-y-5 text-sm">
          {/* Camera selection */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label htmlFor="camera-select" className="text-xs uppercase tracking-wider" style={{ color: 'var(--text-dim)' }}>
                Camera
              </label>
              <button
                type="button"
                onClick={onRefreshCameras}
                className="flex cursor-pointer items-center gap-1 text-xs transition-opacity hover:opacity-100"
                style={{ color: 'var(--gold)', opacity: 0.85 }}
              >
                <RefreshCw size={12} />
                Refresh
              </button>
            </div>
            <select
              id="camera-select"
              value={settings.cameraId}
              onChange={(e) => onChange({ cameraId: e.target.value })}
              className="w-full rounded border px-3 py-2 text-sm outline-none"
              style={{
                background: 'rgba(10,5,19,0.9)',
                borderColor: 'rgba(233,196,106,0.4)',
                color: 'var(--text)',
              }}
            >
              <option value="">Default camera</option>
              {cameras.map((cam, idx) => (
                <option key={cam.deviceId || idx} value={cam.deviceId}>
                  {cam.label || `Camera ${idx + 1}`}
                </option>
              ))}
            </select>
          </div>

          {/* Gesture sensitivity */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label htmlFor="sens-slider" className="text-xs uppercase tracking-wider" style={{ color: 'var(--text-dim)' }}>
                Gesture Sensitivity
              </label>
              <span className="tabular-nums text-xs" style={{ color: 'var(--gold)' }}>
                {settings.gestureSensitivity.toFixed(2)}x
              </span>
            </div>
            <input
              id="sens-slider"
              type="range"
              min={0.5}
              max={1.8}
              step={0.05}
              value={settings.gestureSensitivity}
              onChange={(e) => onChange({ gestureSensitivity: parseFloat(e.target.value) })}
              className="ag-range w-full"
            />
            <div className="mt-1 flex justify-between text-[11px]" style={{ color: 'var(--text-dim)' }}>
              <span>Strict</span>
              <span>Balanced</span>
              <span>Responsive</span>
            </div>
          </div>

          {/* Left-handed mode */}
          <div className="flex items-center justify-between rounded border px-3 py-2.5" style={{ borderColor: 'rgba(233,196,106,0.22)', background: 'rgba(0,0,0,0.25)' }}>
            <div>
              <div className="font-medium">Left-Handed Mode</div>
              <div className="text-xs" style={{ color: 'var(--text-dim)' }}>
                {settings.leftHanded ? 'Left casts · Right moves' : 'Right casts · Left moves'}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.leftHanded}
              onClick={() => onChange({ leftHanded: !settings.leftHanded })}
              className="cursor-pointer rounded border px-3 py-1 text-xs uppercase tracking-wider transition-colors"
              style={{
                borderColor: settings.leftHanded ? 'var(--gold)' : 'rgba(255,255,255,0.22)',
                background: settings.leftHanded ? 'rgba(123,79,216,0.65)' : 'rgba(0,0,0,0.4)',
                color: 'var(--text)',
              }}
            >
              {settings.leftHanded ? 'On' : 'Off'}
            </button>
          </div>

          {/* PiP Size */}
          <div>
            <div className="mb-1.5 text-xs uppercase tracking-wider" style={{ color: 'var(--text-dim)' }}>
              Webcam PiP Size
            </div>
            <div className="grid grid-cols-4 gap-2">
              {PIP_SIZES.map((sz) => {
                const active = settings.pipSize === sz;
                return (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => onChange({ pipSize: sz })}
                    className="cursor-pointer rounded border py-1.5 text-xs transition-colors"
                    style={{
                      borderColor: active ? 'var(--gold)' : 'rgba(233,196,106,0.25)',
                      background: active ? 'rgba(123,79,216,0.6)' : 'rgba(0,0,0,0.3)',
                      color: active ? 'var(--text)' : 'var(--text-dim)',
                    }}
                  >
                    {formatPipLabel(sz)}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Sound toggle */}
          <div className="flex items-center justify-between rounded border px-3 py-2.5" style={{ borderColor: 'rgba(233,196,106,0.22)', background: 'rgba(0,0,0,0.25)' }}>
            <div>
              <div className="font-medium">Sound Effects</div>
              <div className="text-xs" style={{ color: 'var(--text-dim)' }}>
                Procedural spell & impact audio
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={!settings.muted}
              onClick={() => onChange({ muted: !settings.muted })}
              className="cursor-pointer rounded border px-3 py-1 text-xs uppercase tracking-wider transition-colors"
              style={{
                borderColor: !settings.muted ? 'var(--gold)' : 'rgba(255,255,255,0.22)',
                background: !settings.muted ? 'rgba(123,79,216,0.65)' : 'rgba(0,0,0,0.4)',
                color: 'var(--text)',
              }}
            >
              {settings.muted ? 'Muted' : 'On'}
            </button>
          </div>
        </div>

        <div className="mt-6 flex items-center justify-between gap-3 border-t pt-4" style={{ borderColor: 'rgba(233,196,106,0.2)' }}>
          <button
            type="button"
            onClick={onRecalibrate}
            className="cursor-pointer rounded border px-4 py-2 text-xs uppercase tracking-wider transition-colors"
            style={{
              borderColor: 'rgba(233,196,106,0.45)',
              background: 'rgba(0,0,0,0.35)',
              color: 'var(--gold)',
            }}
          >
            Calibrate Hands
          </button>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded border px-5 py-2 text-sm font-medium transition-colors"
            style={{
              borderColor: 'var(--gold)',
              background: 'rgba(123,79,216,0.55)',
              color: 'var(--text)',
            }}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
