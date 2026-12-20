import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Hand,
  Keyboard,
  Pause,
  RotateCcw,
  Settings,
  SunMedium,
  Volume2,
  VolumeX,
  Wifi,
  AlertTriangle,
  Sparkles,
} from 'lucide-react';
import { CalibrationOverlay } from './components/CalibrationOverlay';
import { LanMultiplayerModal } from './components/LanMultiplayerModal';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { SettingsModal } from './components/SettingsModal';
import { CLASS_LIST, CLASSES, loadSelectedClass } from './game/customization';
import { ArcaneGameEngine } from './game/engine';
import {
  DEFAULT_SETTINGS,
  loadSettings,
  PIP_DIMENSIONS,
} from './game/settings';
import { createEmptyHudSnapshot, formatGestureLabel } from './game/ui';
import type {
  CameraDeviceInfo,
  GameSettings,
  HudSnapshot,
  LanConnectionState,
  MageClassId,
} from './game/types';

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<ArcaneGameEngine | null>(null);
  const startingRef = useRef(false);

  const hpFillRef = useRef<HTMLDivElement | null>(null);
  const hpGhostRef = useRef<HTMLDivElement | null>(null);
  const mpFillRef = useRef<HTMLDivElement | null>(null);
  const ehpFillRef = useRef<HTMLDivElement | null>(null);
  const ehpGhostRef = useRef<HTMLDivElement | null>(null);
  const crossRef = useRef<HTMLDivElement | null>(null);
  const vignetteRef = useRef<HTMLDivElement | null>(null);
  const chargeFillRef = useRef<HTMLDivElement | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(() =>
    createEmptyHudSnapshot(loadSelectedClass()),
  );
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings() || DEFAULT_SETTINGS);
  const [cameras, setCameras] = useState<CameraDeviceInfo[]>([]);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [startingAction, setStartingAction] = useState<'duel' | 'practice' | 'lan' | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // LAN / Hotspot WebRTC modal state
  const [lanOpen, setLanOpen] = useState(false);
  const [lanState, setLanState] = useState<LanConnectionState>('idle');
  const [lanDetail, setLanDetail] = useState<string | null>(null);
  const [offerCode, setOfferCode] = useState('');
  const [answerCode, setAnswerCode] = useState('');

  const [calProgress, setCalProgress] = useState({
    pct: 0,
    moveDetected: false,
    castDetected: false,
    brightness: 120,
    lowLight: false,
    done: false,
    hint: 'Raise both open palms into the camera frame',
  });

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const engine = new ArcaneGameEngine(
      mount,
      {
        hpFill: hpFillRef.current,
        hpGhost: hpGhostRef.current,
        mpFill: mpFillRef.current,
        ehpFill: ehpFillRef.current,
        ehpGhost: ehpGhostRef.current,
        crosshair: crossRef.current,
        vignette: vignetteRef.current,
        chargeFill: chargeFillRef.current,
      },
      {
        onHudUpdate: (snapshot) => setHud(snapshot),
        onCalibrationProgress: (progress) => setCalProgress(progress),
        onCamerasChange: (list) => setCameras(list),
        onCameraError: (err) => setCameraError(err),
        onLanStateChange: (state, detail) => {
          setLanState(state);
          setLanDetail(detail ?? null);
        },
      },
    );

    engine.attachMediaElements(videoRef.current, overlayRef.current);
    engineRef.current = engine;
    setSettings(engine.getSettings());

    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      engine.startPracticeMode(
        params.get('mode') === 'drill' ? 'gesture_practice' : 'duel',
      );
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleSelectClass = (mageClass: MageClassId) => {
    engineRef.current?.setMageClass(mageClass);
  };

  const launchWebcam = async (mode: 'duel' | 'gesture_practice', actionKey: 'duel' | 'practice') => {
    if (!engineRef.current || startingRef.current) return;
    startingRef.current = true;
    setStartingAction(actionKey);
    setCameraError(null);
    try {
      await engineRef.current.startWebcamDuel(false, mode);
    } finally {
      startingRef.current = false;
      setStartingAction(null);
    }
  };

  const handleStartWebcamDuel = (e?: React.MouseEvent<HTMLButtonElement>) => {
    e?.currentTarget.blur();
    void launchWebcam('duel', 'duel');
  };

  const handleStartWebcamPractice = (e?: React.MouseEvent<HTMLButtonElement>) => {
    e?.currentTarget.blur();
    void launchWebcam('gesture_practice', 'practice');
  };

  const handleStartKeyboardPractice = (e?: React.MouseEvent<HTMLButtonElement>) => {
    e?.currentTarget.blur();
    engineRef.current?.startPracticeMode('gesture_practice');
  };

  const handleSettingsChange = (patch: Partial<GameSettings>) => {
    engineRef.current?.updateSettings(patch);
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const handleOpenSettings = (e?: React.MouseEvent<HTMLButtonElement>) => {
    e?.currentTarget.blur();
    if (hud.screen === 'playing') {
      engineRef.current?.pauseGame();
    }
    setSettingsOpen(true);
    void engineRef.current?.refreshCameras();
  };

  const handleRecalibrate = async () => {
    setSettingsOpen(false);
    await engineRef.current?.recalibrateFromSettings();
  };

  const handleStartLanMatch = async (useCamera: boolean) => {
    if (!engineRef.current || startingRef.current) return;
    setLanOpen(false);
    if (useCamera) {
      startingRef.current = true;
      setStartingAction('lan');
    }
    try {
      await engineRef.current.startLanMatch(useCamera);
    } finally {
      startingRef.current = false;
      setStartingAction(null);
    }
  };

  const pipDims = PIP_DIMENSIONS[settings.pipSize];
  const showPip =
    (hud.screen === 'calibration' || (hud.screen === 'playing' && hud.inputMode === 'webcam')) &&
    settings.pipSize !== 'hidden';
  const activeClass = CLASSES[hud.mageClass];
  const isStarting = startingAction !== null;

  const enemyLabel =
    hud.duelMode === 'lan_pvp'
      ? `LAN Rival · ${hud.opponentClass || 'Mage'}`
      : hud.duelMode === 'gesture_practice'
      ? 'Training Dummy'
      : `Sentinel Lv ${hud.enemyLevel}`;

  return (
    <div
      className="relative h-[100dvh] w-screen overflow-hidden select-none"
      style={{ background: 'var(--ink)' }}
    >
      {/* Isolated WebGL canvas host */}
      <div ref={mountRef} className="fixed inset-0 z-0" data-testid="game-canvas-host" />

      {/* Damage screen vignette */}
      <div
        ref={vignetteRef}
        className="pointer-events-none fixed inset-0 z-10"
        style={{
          opacity: 0,
          boxShadow: 'inset 0 0 140px rgba(235, 50, 75, 0.9)',
        }}
      />

      {/* Aim Crosshair */}
      <div
        ref={crossRef}
        className="pointer-events-none fixed z-10"
        style={{
          display: hud.screen === 'playing' ? 'block' : 'none',
          width: 28,
          height: 28,
          marginLeft: -14,
          marginTop: -14,
          left: '50%',
          top: '50%',
        }}
      >
        <svg viewBox="0 0 28 28" width="28" height="28" aria-hidden="true">
          <circle cx="14" cy="14" r="10" fill="none" stroke="#120920" strokeWidth="4" />
          <circle cx="14" cy="14" r="10" fill="none" stroke="#e9c46a" strokeWidth="1.8" />
          <circle cx="14" cy="14" r="2.2" fill={activeClass.hex} />
        </svg>
      </div>

      {/* Persistent mirrored webcam video + hand skeleton overlay PiP */}
      <div
        className="fixed right-2.5 bottom-12 z-20 max-w-[44vw] overflow-hidden rounded-md border-2 shadow-xl transition-all duration-150 sm:right-3 sm:bottom-3"
        style={{
          width: showPip ? pipDims.width : 0,
          height: showPip ? pipDims.height : 0,
          maxHeight: showPip ? '32vw' : 0,
          opacity: showPip ? 1 : 0,
          pointerEvents: showPip ? 'auto' : 'none',
          borderColor: 'var(--gold)',
          background: '#05020a',
        }}
        data-testid="webcam-pip"
      >
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className="absolute inset-0 h-full w-full object-cover"
          style={{ transform: 'scaleX(-1)' }}
        />
        <canvas
          ref={overlayRef}
          width={320}
          height={240}
          className="absolute inset-0 h-full w-full object-cover"
          style={{ transform: 'scaleX(-1)' }}
        />
      </div>

      {/* Playing HUD (responsive for both desktop & narrow portrait phones) */}
      {hud.screen === 'playing' && (
        <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-2.5 sm:p-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
            {/* Row 1 on mobile: Player Card + Utility Buttons */}
            <div className="flex items-start justify-between gap-2 sm:contents">
              {/* Top-left: Player Vitality, Mana, Charge & Shield */}
              <div
                className="w-full max-w-[230px] rounded-md border px-2.5 py-2 shadow-lg sm:min-w-[215px] sm:max-w-[240px] sm:px-3.5 sm:py-2.5"
                style={{
                  background: 'rgba(18, 9, 32, 0.84)',
                  borderColor: 'rgba(233, 196, 106, 0.35)',
                }}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-[11px] uppercase tracking-wider sm:text-xs" style={{ color: activeClass.hex }}>
                    {hud.mageClass}
                  </span>
                  <span className="shrink-0 tabular-nums text-[10px] sm:text-xs" style={{ color: 'var(--gold)' }}>
                    Lv {hud.level} · {hud.xpInLevel}/{hud.xpPerLevel} XP
                  </span>
                </div>

                {/* HP */}
                <div className="mt-1.5">
                  <div className="mb-0.5 flex justify-between text-[10px] uppercase tracking-wider sm:text-[11px]">
                    <span style={{ color: 'var(--text-dim)' }}>HP</span>
                    <span className="tabular-nums font-medium">{hud.hp}/{hud.maxHp}</span>
                  </div>
                  <div className="relative h-2 w-full overflow-hidden rounded-sm border sm:h-2.5" style={{ borderColor: 'rgba(233,196,106,0.45)', background: 'rgba(0,0,0,0.55)' }}>
                    <div ref={hpGhostRef} className="absolute inset-0 origin-left" style={{ background: '#ffd6de', transform: 'scaleX(1)' }} />
                    <div ref={hpFillRef} className="relative h-full w-full origin-left" style={{ background: 'var(--danger)', transform: 'scaleX(1)' }} />
                  </div>
                </div>

                {/* MP */}
                <div className="mt-1">
                  <div className="mb-0.5 flex justify-between text-[10px] uppercase tracking-wider sm:text-[11px]">
                    <span style={{ color: 'var(--text-dim)' }}>
                      {hud.duelMode === 'gesture_practice' ? 'MP (Fast)' : 'MP'}
                    </span>
                    <span className="tabular-nums font-medium">{hud.mp}/{hud.maxMp}</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-sm border sm:h-2" style={{ borderColor: 'rgba(233,196,106,0.4)', background: 'rgba(0,0,0,0.55)' }}>
                    <div ref={mpFillRef} className="h-full w-full origin-left" style={{ background: 'var(--mana)', transform: 'scaleX(1)' }} />
                  </div>
                </div>

                {/* Charge meter */}
                <div className="mt-1">
                  <div className="mb-0.5 flex justify-between text-[10px] uppercase tracking-wider">
                    <span style={{ color: 'var(--text-dim)' }}>Charge</span>
                    <span className="tabular-nums" style={{ color: hud.chargeRatio >= 1 ? 'var(--gold)' : 'var(--text-dim)' }}>
                      {Math.round(hud.chargeRatio * 100)}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-sm" style={{ background: 'rgba(255,255,255,0.12)' }}>
                    <div ref={chargeFillRef} className="h-full w-full origin-left" style={{ background: 'var(--gold)', transform: 'scaleX(0)' }} />
                  </div>
                </div>

                {hud.shieldActive && (
                  <div
                    className="mt-1.5 flex items-center justify-between rounded-sm border px-2 py-0.5 text-[10px] uppercase tracking-wider"
                    style={{ borderColor: 'rgba(102,255,204,0.5)', background: 'rgba(18,74,62,0.45)', color: 'var(--shield)' }}
                  >
                    <span>Arcane Shield</span>
                    <span className="tabular-nums">{hud.shieldRemaining.toFixed(1)}s</span>
                  </div>
                )}
              </div>

              {/* Top-right: Utility Icon Buttons */}
              <div className="pointer-events-auto flex shrink-0 items-center gap-1.5 sm:order-3 sm:gap-2">
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={settings.muted ? 'Unmute audio' : 'Mute audio'}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    handleSettingsChange({ muted: !settings.muted });
                  }}
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded border transition-colors sm:h-9 sm:w-9"
                  style={{
                    background: 'rgba(18, 9, 32, 0.85)',
                    borderColor: 'rgba(233, 196, 106, 0.45)',
                    color: 'var(--gold)',
                  }}
                >
                  {settings.muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label="Open settings"
                  onClick={handleOpenSettings}
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded border transition-colors sm:h-9 sm:w-9"
                  style={{
                    background: 'rgba(18, 9, 32, 0.85)',
                    borderColor: 'rgba(233, 196, 106, 0.45)',
                    color: 'var(--gold)',
                  }}
                >
                  <Settings size={15} />
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label="Pause game"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    engineRef.current?.pauseGame();
                  }}
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded border transition-colors sm:h-9 sm:w-9"
                  style={{
                    background: 'rgba(18, 9, 32, 0.85)',
                    borderColor: 'rgba(233, 196, 106, 0.45)',
                    color: 'var(--gold)',
                  }}
                >
                  <Pause size={15} />
                </button>
              </div>
            </div>

            {/* Top-center: Enemy / Dummy / LAN Rival + Gesture Drill Prompt + Warnings */}
            <div className="flex flex-col items-center gap-1.5 sm:order-2 sm:gap-2">
              <div
                className="w-full max-w-[290px] rounded-md border px-3 py-1.5 text-center shadow-lg sm:min-w-[260px] sm:px-4 sm:py-2"
                style={{
                  background: 'rgba(18, 9, 32, 0.84)',
                  borderColor: hud.duelMode === 'lan_pvp' ? 'rgba(102,255,204,0.45)' : 'rgba(233, 196, 106, 0.35)',
                }}
              >
                <div className="flex items-center justify-between gap-4 text-[10px] uppercase tracking-wider sm:text-[11px]">
                  <span style={{ color: hud.duelMode === 'lan_pvp' ? 'var(--shield)' : '#d89eff' }}>
                    {enemyLabel}
                  </span>
                  <span className="tabular-nums" style={{ color: 'var(--text-dim)' }}>
                    {hud.ehp}/{hud.eMax}
                  </span>
                </div>
                <div className="relative mt-1 h-2 w-full overflow-hidden rounded-sm border sm:h-2.5" style={{ borderColor: 'rgba(233,196,106,0.45)', background: 'rgba(0,0,0,0.55)' }}>
                  <div ref={ehpGhostRef} className="absolute inset-0 origin-left" style={{ background: '#f2c9ff', transform: 'scaleX(1)' }} />
                  <div ref={ehpFillRef} className="relative h-full w-full origin-left" style={{ background: hud.duelMode === 'lan_pvp' ? '#49d4a6' : '#b04fd8', transform: 'scaleX(1)' }} />
                </div>
                {(hud.burnActive || hud.slowActive || hud.combo > 1) && (
                  <div className="mt-1 flex items-center justify-center gap-3 text-[10px] uppercase tracking-wider">
                    {hud.burnActive && <span style={{ color: '#ff8a5b' }}>Burning</span>}
                    {hud.slowActive && <span style={{ color: '#8ad8ff' }}>Chilled</span>}
                    {hud.combo > 1 && <span className="tabular-nums" style={{ color: 'var(--gold)' }}>{hud.combo} Hit Combo</span>}
                  </div>
                )}
              </div>

              {/* Guided Gesture Drill Card (Practice Mode) */}
              {hud.drill && (
                <div
                  className="max-w-[92vw] rounded border px-3 py-1.5 text-center shadow-lg sm:px-4"
                  style={{
                    background: 'rgba(24, 13, 46, 0.9)',
                    borderColor: 'rgba(233, 196, 106, 0.5)',
                  }}
                >
                  <div className="flex items-center justify-center gap-1.5 text-[10px] uppercase tracking-wider sm:text-[11px]" style={{ color: 'var(--gold)' }}>
                    <Sparkles size={12} />
                    <span>Next: {hud.drill.targetGestureLabel}</span>
                  </div>
                  <div className="mt-0.5 text-[10px] sm:text-[11px]" style={{ color: 'var(--text-dim)' }}>
                    {hud.drill.targetName}
                    {hud.inputMode === 'practice' ? ` (${hud.drill.targetKeyHint})` : ''}
                    {' · '}
                    <span className="tabular-nums" style={{ color: '#9ad1ff' }}>Done {hud.drill.completedCount}</span>
                    {' · '}
                    <span className="tabular-nums" style={{ color: 'var(--gold)' }}>Streak {hud.drill.streak}</span>
                  </div>
                </div>
              )}

              {hud.roundBanner && (
                <div
                  className="max-w-[92vw] rounded border px-3 py-1 text-[11px] font-medium tracking-wider uppercase sm:px-4 sm:text-xs"
                  style={{
                    background: 'rgba(40, 22, 70, 0.92)',
                    borderColor: 'var(--gold)',
                    color: 'var(--gold)',
                  }}
                >
                  {hud.roundBanner}
                </div>
              )}

              {hud.inputMode === 'webcam' && hud.handStatus === 'lost' && (
                <div
                  className="flex items-center gap-2 rounded border px-3 py-1 text-[11px] font-medium sm:px-3.5 sm:py-1.5 sm:text-xs"
                  style={{
                    background: 'rgba(72, 20, 32, 0.9)',
                    borderColor: 'rgba(255, 130, 140, 0.7)',
                    color: '#ffd2d6',
                  }}
                  role="status"
                >
                  <AlertTriangle size={14} />
                  <span>Hand lost — move into frame</span>
                </div>
              )}

              {hud.inputMode === 'webcam' && hud.lowLight && (
                <div
                  className="flex items-center gap-2 rounded border px-3 py-1 text-[11px] font-medium sm:px-3.5 sm:py-1.5 sm:text-xs"
                  style={{
                    background: 'rgba(78, 44, 12, 0.9)',
                    borderColor: 'rgba(255, 198, 96, 0.7)',
                    color: '#ffe2ad',
                  }}
                  role="status"
                >
                  <SunMedium size={14} />
                  <span>Low light warning — add front lighting</span>
                </div>
              )}
            </div>
          </div>

          {/* Bottom-center gesture / key cue strip */}
          <div className="flex justify-center">
            <div
              className="max-w-[95vw] rounded border px-3 py-1 text-center text-[10px] tracking-wide sm:px-4 sm:py-1.5 sm:text-xs"
              style={{
                background: 'rgba(18, 9, 32, 0.8)',
                borderColor: 'rgba(233, 196, 106, 0.25)',
                color: 'var(--text-dim)',
              }}
            >
              {hud.inputMode === 'webcam' ? (
                <span className="flex items-center justify-center gap-2.5 sm:gap-3">
                  <span>
                    Move ({settings.leftHanded ? 'R' : 'L'}):{' '}
                    <strong style={{ color: 'var(--gold)' }}>{formatGestureLabel(hud.gestureMove)}</strong>
                  </span>
                  <span style={{ opacity: 0.4 }}>·</span>
                  <span>
                    Cast ({settings.leftHanded ? 'L' : 'R'}):{' '}
                    <strong style={{ color: '#9ad1ff' }}>{formatGestureLabel(hud.gestureCast)}</strong>
                  </span>
                </span>
              ) : (
                <span>
                  WASD Move · LMB/1 Bolt · 2 Twin · 3 Homing · 4 Blast · Hold RMB/5 Charge · Space Shield
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Title Screen — clean mobile portrait & desktop landscape framing */}
      {hud.screen === 'title' && (
        <div
          className="fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-6 md:p-8"
          style={{
            background:
              'linear-gradient(180deg, rgba(12,6,24,0.86) 0%, rgba(12,6,24,0.06) 36%, rgba(12,6,24,0.08) 54%, rgba(12,6,24,0.92) 100%)',
          }}
        >
          {/* Upper band: utility bar sits ABOVE title on mobile so it NEVER overlaps the SVG text */}
          <div className="relative flex w-full flex-col items-center gap-1.5 sm:pt-1">
            <div className="flex w-full items-center justify-end gap-2 sm:absolute sm:top-0 sm:right-0 sm:w-auto">
              <PWAInstallButton compact />
              <button
                type="button"
                aria-label="Open settings"
                onClick={handleOpenSettings}
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded border transition-colors sm:h-10 sm:w-10"
                style={{
                  background: 'rgba(20, 10, 38, 0.85)',
                  borderColor: 'rgba(233, 196, 106, 0.45)',
                  color: 'var(--gold)',
                }}
              >
                <Settings size={17} />
              </button>
            </div>

            <svg
              viewBox="0 0 640 124"
              className="w-full max-w-[340px] sm:max-w-[490px]"
              role="img"
              aria-label="Arcane Gesture"
            >
              <defs>
                <filter id="ag-shadow" x="-10%" y="-10%" width="120%" height="130%">
                  <feDropShadow dx="0" dy="4" stdDeviation="4" floodColor="#07030e" floodOpacity="0.85" />
                </filter>
              </defs>
              <g transform="translate(320, 22)" filter="url(#ag-shadow)">
                <polygon points="0,-14 12,0 0,14 -12,0" fill="#2c1752" stroke="#e9c46a" strokeWidth="2.2" />
                <polygon points="0,-6 5,0 0,6 -5,0" fill="#e9c46a" />
                <line x1="-110" y1="0" x2="-24" y2="0" stroke="#e9c46a" strokeWidth="1.5" strokeOpacity="0.7" />
                <line x1="24" y1="0" x2="110" y2="0" stroke="#e9c46a" strokeWidth="1.5" strokeOpacity="0.7" />
              </g>
              <text
                x="320"
                y="84"
                textAnchor="middle"
                fill="#e9c46a"
                stroke="#0c0618"
                strokeWidth="6"
                paintOrder="stroke fill"
                filter="url(#ag-shadow)"
                style={{
                  fontFamily: 'Georgia, "Times New Roman", serif',
                  fontSize: '54px',
                  fontWeight: 700,
                  letterSpacing: '0.09em',
                }}
              >
                ARCANE GESTURE
              </text>
              <text
                x="320"
                y="110"
                textAnchor="middle"
                fill="#d8cbff"
                style={{
                  fontFamily: 'Georgia, "Times New Roman", serif',
                  fontSize: '13px',
                  letterSpacing: '0.28em',
                  opacity: 0.85,
                }}
              >
                FIRST-PERSON WIZARD DUEL
              </text>
            </svg>
          </div>

          {/* Lower band: compact single-row class selector + sleek actions */}
          <div className="mx-auto flex w-full max-w-3xl flex-col items-center text-center">
            <div className="grid w-full max-w-md grid-cols-3 gap-1.5 sm:flex sm:w-auto sm:max-w-none sm:flex-wrap sm:justify-center sm:gap-2.5">
              {CLASS_LIST.map((cls) => {
                const selected = hud.mageClass === cls.id;
                return (
                  <button
                    key={cls.id}
                    type="button"
                    onClick={() => handleSelectClass(cls.id)}
                    aria-pressed={selected}
                    className="cursor-pointer rounded-md border px-2 py-1.5 text-[11px] transition-colors sm:px-4 sm:py-2 sm:text-sm"
                    style={{
                      borderColor: selected ? cls.hex : 'rgba(233, 196, 106, 0.35)',
                      background: selected ? 'rgba(72, 42, 132, 0.9)' : 'rgba(20, 10, 38, 0.82)',
                      color: selected ? '#fff' : 'var(--text-dim)',
                    }}
                  >
                    <div className="flex items-center justify-center gap-1.5 font-medium sm:gap-2">
                      <span className="inline-block h-2 w-2 shrink-0 rounded-full sm:h-2.5 sm:w-2.5" style={{ background: cls.hex }} />
                      <span className="truncate">{cls.id}</span>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="mt-1.5 text-[11px] sm:mt-2 sm:text-xs" style={{ color: 'var(--text-dim)' }}>
              {activeClass.tagline}
            </div>

            <div className="mt-3 flex w-full max-w-xs flex-col items-stretch gap-2 sm:mt-4 sm:w-auto sm:max-w-none sm:flex-row sm:flex-wrap sm:items-center sm:justify-center sm:gap-2.5">
              <button
                type="button"
                data-start="true"
                disabled={isStarting}
                onClick={handleStartWebcamDuel}
                className="flex cursor-pointer items-center justify-center gap-2 rounded-md border-2 px-5 py-2 text-sm font-medium tracking-wide transition-colors disabled:opacity-60 sm:py-2.5"
                style={{
                  borderColor: 'var(--gold)',
                  background: 'rgba(110, 68, 198, 0.92)',
                  color: '#fff',
                }}
              >
                <Camera size={16} />
                <span>{startingAction === 'duel' ? 'Starting Camera…' : 'Start Duel (Webcam)'}</span>
              </button>

              <button
                type="button"
                disabled={isStarting}
                onClick={handleStartWebcamPractice}
                className="flex cursor-pointer items-center justify-center gap-2 rounded-md border px-4 py-2 text-xs font-medium transition-colors disabled:opacity-60 sm:py-2.5 sm:text-sm"
                style={{
                  borderColor: 'rgba(233, 196, 106, 0.6)',
                  background: 'rgba(30, 16, 56, 0.88)',
                  color: 'var(--gold)',
                }}
              >
                <Hand size={15} />
                <span>{startingAction === 'practice' ? 'Starting Camera…' : 'Gesture Practice (Webcam)'}</span>
              </button>

              <button
                type="button"
                disabled={isStarting}
                onClick={() => setLanOpen(true)}
                className="flex cursor-pointer items-center justify-center gap-2 rounded-md border px-4 py-2 text-xs font-medium transition-colors disabled:opacity-60 sm:py-2.5 sm:text-sm"
                style={{
                  borderColor: hud.lanConnected ? 'var(--shield)' : 'rgba(102, 255, 204, 0.48)',
                  background: hud.lanConnected ? 'rgba(18, 74, 62, 0.7)' : 'rgba(14, 38, 36, 0.84)',
                  color: '#a8ffdf',
                }}
              >
                <Wifi size={15} />
                <span>{hud.lanConnected ? 'LAN Connected' : 'LAN / Hotspot 1v1'}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleStartKeyboardPractice}
              className="mt-2 flex cursor-pointer items-center gap-1.5 text-[11px] underline-offset-4 hover:underline sm:mt-2.5 sm:text-xs"
              style={{ color: 'rgba(233, 196, 106, 0.84)' }}
            >
              <Keyboard size={13} />
              <span>No webcam? Practice with Keyboard & Mouse</span>
            </button>

            {cameraError && (
              <div
                className="mt-2.5 max-w-md rounded border px-3 py-1.5 text-[11px] leading-relaxed sm:mt-3 sm:px-4 sm:py-2 sm:text-xs"
                style={{
                  borderColor: 'rgba(255, 130, 140, 0.65)',
                  background: 'rgba(65, 16, 28, 0.92)',
                  color: '#ffd6da',
                }}
                role="alert"
              >
                {cameraError}
              </div>
            )}

            <div className="mt-3 text-center text-[10px] leading-snug tracking-wide sm:mt-4 sm:text-xs" style={{ color: 'rgba(243, 236, 255, 0.72)' }}>
              Left palm Move · Point Bolt · Peace Twin · Pinch Homing · Palm Blast · Fist→Palm Charge · Two Palms Shield
            </div>
          </div>
        </div>
      )}

      {/* Calibration Overlay */}
      {hud.screen === 'calibration' && (
        <CalibrationOverlay
          progress={calProgress}
          leftHanded={settings.leftHanded}
          onSkip={() => engineRef.current?.skipCalibrationAndPlay()}
          onCancel={() => engineRef.current?.returnToTitle()}
        />
      )}

      {/* Pause Modal */}
      {hud.screen === 'paused' && !settingsOpen && !lanOpen && (
        <div
          className="fixed inset-0 z-20 flex items-center justify-center p-4"
          style={{ background: 'rgba(10, 5, 19, 0.76)' }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="pause-title"
        >
          <div
            className="w-full max-w-sm rounded-lg border p-6 text-center shadow-2xl"
            style={{ background: 'var(--surface-strong)', borderColor: 'rgba(233, 196, 106, 0.5)' }}
          >
            <h2 id="pause-title" className="text-2xl uppercase tracking-wider" style={{ color: 'var(--gold)' }}>
              Paused
            </h2>
            <p className="mt-1 text-xs" style={{ color: 'var(--text-dim)' }}>
              {hud.mageClass} · Lv {hud.level} ·{' '}
              {hud.duelMode === 'lan_pvp'
                ? 'LAN / Hotspot 1v1'
                : hud.duelMode === 'gesture_practice'
                ? 'Gesture Practice'
                : `Sentinel Lv ${hud.enemyLevel}`}
            </p>
            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => engineRef.current?.resumeGame()}
                className="cursor-pointer rounded border-2 py-2.5 text-sm font-medium"
                style={{ borderColor: 'var(--gold)', background: 'rgba(110, 68, 198, 0.85)', color: '#fff' }}
              >
                Resume Duel
              </button>
              <button
                type="button"
                onClick={handleOpenSettings}
                className="cursor-pointer rounded border py-2 text-sm"
                style={{ borderColor: 'rgba(233,196,106,0.4)', background: 'rgba(0,0,0,0.3)', color: 'var(--gold)' }}
              >
                Settings & Calibration
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.restartDuel(true)}
                className="cursor-pointer rounded border py-2 text-sm"
                style={{ borderColor: 'rgba(233,196,106,0.3)', background: 'rgba(0,0,0,0.3)', color: 'var(--text)' }}
              >
                Restart Round
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.returnToTitle()}
                className="cursor-pointer rounded border py-2 text-sm"
                style={{ borderColor: 'rgba(255,255,255,0.18)', background: 'rgba(0,0,0,0.2)', color: 'var(--text-dim)' }}
              >
                Return to Title
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Victory / Defeat Modal */}
      {hud.screen === 'gameover' && hud.summary && (
        <div
          className="fixed inset-0 z-20 flex items-center justify-center p-4"
          style={{ background: 'rgba(10, 5, 19, 0.85)' }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="gameover-title"
        >
          <div
            className="w-full max-w-md rounded-lg border p-6 text-center shadow-2xl"
            style={{ background: 'var(--surface-strong)', borderColor: 'rgba(233, 196, 106, 0.5)' }}
          >
            <h2
              id="gameover-title"
              className="text-3xl uppercase tracking-wider"
              style={{ color: hud.summary.outcome === 'victory' ? 'var(--gold)' : '#ff8a9c' }}
            >
              {hud.summary.outcome === 'victory' ? 'Victory!' : 'Duel Lost'}
            </h2>
            <p className="mt-1 text-xs uppercase tracking-widest" style={{ color: 'var(--text-dim)' }}>
              {hud.summary.duelMode === 'lan_pvp'
                ? `${hud.summary.mageClass} vs ${hud.summary.opponentClass || 'Rival'} (LAN)`
                : `${hud.summary.mageClass} · Sentinel Lv ${hud.summary.enemyLevel}`}
            </p>

            <div className="mt-5 grid grid-cols-3 gap-2 text-center sm:gap-2.5">
              <div className="rounded border p-2 sm:p-2.5" style={{ borderColor: 'rgba(233,196,106,0.25)', background: 'rgba(0,0,0,0.3)' }}>
                <div className="tabular-nums text-lg font-semibold sm:text-xl" style={{ color: 'var(--gold)' }}>
                  {hud.summary.enemyHpRemaining}/{hud.summary.enemyMaxHp}
                </div>
                <div className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--text-dim)' }}>
                  Enemy HP
                </div>
              </div>
              <div className="rounded border p-2 sm:p-2.5" style={{ borderColor: 'rgba(233,196,106,0.25)', background: 'rgba(0,0,0,0.3)' }}>
                <div className="tabular-nums text-lg font-semibold sm:text-xl" style={{ color: '#9ad1ff' }}>
                  {hud.summary.hitsLanded}
                </div>
                <div className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--text-dim)' }}>
                  Hits Landed
                </div>
              </div>
              <div className="rounded border p-2 sm:p-2.5" style={{ borderColor: 'rgba(233,196,106,0.25)', background: 'rgba(0,0,0,0.3)' }}>
                <div className="tabular-nums text-lg font-semibold sm:text-xl" style={{ color: '#c89eff' }}>
                  +{hud.summary.xpEarned}
                </div>
                <div className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--text-dim)' }}>
                  XP Earned
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                data-start="true"
                onClick={() => engineRef.current?.restartDuel(true)}
                className="flex cursor-pointer items-center gap-2 rounded border-2 px-5 py-2.5 text-sm font-medium"
                style={{ borderColor: 'var(--gold)', background: 'rgba(110, 68, 198, 0.9)', color: '#fff' }}
              >
                <RotateCcw size={15} />
                <span>{hud.summary.duelMode === 'lan_pvp' ? 'Rematch' : 'Try Again'}</span>
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.returnToTitle()}
                className="cursor-pointer rounded border px-5 py-2.5 text-sm"
                style={{ borderColor: 'rgba(233,196,106,0.35)', background: 'rgba(0,0,0,0.3)', color: 'var(--text-dim)' }}
              >
                Title Screen
              </button>
            </div>
          </div>
        </div>
      )}

      {/* LAN / Hotspot Multiplayer Modal */}
      {lanOpen && (
        <LanMultiplayerModal
          lanState={lanState}
          lanDetail={lanDetail}
          offerCode={offerCode}
          answerCode={answerCode}
          onCreateOffer={async () => {
            if (!engineRef.current) return;
            const code = await engineRef.current.createLanOffer();
            setOfferCode(code);
          }}
          onAcceptAnswer={async (code) => {
            if (!engineRef.current) return;
            await engineRef.current.acceptLanAnswer(code);
          }}
          onJoinOffer={async (code) => {
            if (!engineRef.current) return;
            const ans = await engineRef.current.joinLanOffer(code);
            setAnswerCode(ans);
          }}
          onStartLanMatch={(useCam) => void handleStartLanMatch(useCam)}
          onClose={() => setLanOpen(false)}
        />
      )}

      {/* Settings Modal */}
      {settingsOpen && (
        <SettingsModal
          settings={settings}
          cameras={cameras}
          onChange={handleSettingsChange}
          onRefreshCameras={() => void engineRef.current?.refreshCameras()}
          onRecalibrate={() => void handleRecalibrate()}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {/* Offline status indicator */}
      <OfflineIndicator />
    </div>
  );
}
