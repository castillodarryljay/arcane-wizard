import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { HAND_BONES, handSpan } from './gestureRecognizer';
import type { CameraDeviceInfo, DualHands, TrackedHand } from './types';

export interface HandFrameResult {
  hands: DualHands;
  brightness: number;
  lowLight: boolean;
}

const LOW_LIGHT_THRESHOLD = 52; // 0..255 mean luminance

export function formatCameraError(error: unknown): string {
  const err = error as { name?: string; message?: string } | null;
  const name = err?.name || '';
  const msg = err?.message || String(error);
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Camera permission was denied. Allow camera access in your browser settings, then try again (or use Keyboard/Mouse).';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No webcam was found on this device. Connect a camera or practice with keyboard & mouse.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Your camera is already in use by another app. Close it or pick another camera in Settings.';
  }
  if (name === 'OverconstrainedError') {
    return 'Selected camera could not start with the requested settings. Pick another camera in Settings.';
  }
  if (name === 'AbortError' || /interrupted by a new load request/i.test(msg)) {
    return 'Camera startup was interrupted. Please tap Start once more to retry.';
  }
  if (name === 'SecurityError') {
    return 'Camera access requires HTTPS or localhost.';
  }
  return `Camera or hand tracking failed: ${msg}`;
}

export async function listVideoCameras(): Promise<CameraDeviceInfo[]> {
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices
      .filter((d) => d.kind === 'videoinput')
      .map((d, idx) => ({
        deviceId: d.deviceId,
        label: d.label || `Camera ${idx + 1}`,
      }));
  } catch {
    return [];
  }
}

async function safePlayVideo(video: HTMLVideoElement): Promise<void> {
  // Ensure mobile Safari / Chrome inline muted autoplay attributes are always present
  video.muted = true;
  video.defaultMuted = true;
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  video.setAttribute('webkit-playsinline', '');
  video.setAttribute('muted', '');
  video.setAttribute('autoplay', '');

  // Wait briefly for metadata so play() isn't raced against srcObject initialization
  if (video.readyState < 1) {
    await new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        video.removeEventListener('loadedmetadata', finish);
        video.removeEventListener('canplay', finish);
        window.clearTimeout(timer);
        resolve();
      };
      video.addEventListener('loadedmetadata', finish, { once: true });
      video.addEventListener('canplay', finish, { once: true });
      const timer = window.setTimeout(finish, 2000);
    });
  }

  // Try play(), gracefully handling AbortError on mobile Chrome ("interrupted by a new load request")
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const p = video.play();
      if (p !== undefined) await p;
      return;
    } catch (err) {
      const name = (err as { name?: string } | null)?.name || '';
      const msg = (err as { message?: string } | null)?.message || String(err);
      const isInterrupted =
        name === 'AbortError' || /interrupted by a new load request/i.test(msg);
      if (isInterrupted && attempt === 0) {
        await new Promise((r) => window.setTimeout(r, 150));
        if (!video.paused && video.readyState >= 2) return;
        continue;
      }
      if (isInterrupted && video.readyState >= 2) {
        // Stream is already active and rendering frames; don't abort startup
        return;
      }
      throw err;
    }
  }
}

export class HandTracker {
  private landmarker: HandLandmarker | null = null;
  private video: HTMLVideoElement | null = null;
  private overlayCanvas: HTMLCanvasElement | null = null;
  private ovCtx: CanvasRenderingContext2D | null = null;
  private stream: MediaStream | null = null;
  private activeCameraId = '';
  private startPromise: Promise<CameraDeviceInfo[]> | null = null;
  private lastVideoTime = -1;
  private lastBrightnessSampleAt = 0;
  private currentBrightness = 120;

  private readonly lumCanvas: HTMLCanvasElement;
  private readonly lumCtx: CanvasRenderingContext2D | null;

  constructor() {
    this.lumCanvas = document.createElement('canvas');
    this.lumCanvas.width = 32;
    this.lumCanvas.height = 24;
    this.lumCtx = this.lumCanvas.getContext('2d', { willReadFrequently: true });
  }

  public isReady(): boolean {
    return Boolean(this.landmarker && this.video && this.stream && this.hasLiveTrack());
  }

  private hasLiveTrack(): boolean {
    if (!this.stream) return false;
    return this.stream.getVideoTracks().some((t) => t.readyState === 'live');
  }

  public getActiveCameraId(): string {
    return this.activeCameraId;
  }

  public attachElements(video: HTMLVideoElement | null, overlay: HTMLCanvasElement | null): void {
    this.video = video;
    this.overlayCanvas = overlay;
    this.ovCtx = overlay ? overlay.getContext('2d') : null;
  }

  public start(preferredCameraId = ''): Promise<CameraDeviceInfo[]> {
    // Serialize concurrent start requests so a double-tap never interrupts video.play()
    if (this.startPromise) return this.startPromise;

    this.startPromise = this.doStart(preferredCameraId).finally(() => {
      this.startPromise = null;
    });
    return this.startPromise;
  }

  private async doStart(preferredCameraId: string): Promise<CameraDeviceInfo[]> {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('This browser does not support webcam capture (getUserMedia).');
    }

    const sameCameraRequested =
      !preferredCameraId || preferredCameraId === this.activeCameraId;

    // Reuse already-live stream for the same camera to prevent interrupting video playback
    if (this.stream && this.hasLiveTrack() && sameCameraRequested) {
      if (this.video) {
        if (this.video.srcObject !== this.stream) {
          this.video.srcObject = this.stream;
        }
        if (this.video.paused) {
          await safePlayVideo(this.video);
        }
      }
      if (!this.landmarker) {
        await this.ensureLandmarker();
      }
      return listVideoCameras();
    }

    this.stopStream();

    const videoConstraints: MediaTrackConstraints = preferredCameraId
      ? {
          deviceId: { exact: preferredCameraId },
          width: { ideal: 640 },
          height: { ideal: 480 },
        }
      : {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
        };

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: videoConstraints, audio: false });
    } catch (err) {
      if (preferredCameraId) {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false,
        });
      } else {
        throw err;
      }
    }

    this.stream = stream;
    const trackSettings = stream.getVideoTracks()[0]?.getSettings();
    this.activeCameraId = trackSettings?.deviceId || preferredCameraId;

    try {
      if (this.video) {
        this.video.srcObject = stream;
        await safePlayVideo(this.video);
      }
      await this.ensureLandmarker();
    } catch (err) {
      this.stopStream();
      throw err;
    }

    this.lastVideoTime = -1;
    return listVideoCameras();
  }

  private async ensureLandmarker(): Promise<void> {
    if (this.landmarker) return;
    const fileset = await FilesetResolver.forVisionTasks(
      'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm',
    );
    const makeOpts = (delegate: 'GPU' | 'CPU') => ({
      baseOptions: {
        modelAssetPath:
          'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
        delegate,
      },
      runningMode: 'VIDEO' as const,
      numHands: 2,
    });
    try {
      this.landmarker = await HandLandmarker.createFromOptions(fileset, makeOpts('GPU'));
    } catch {
      this.landmarker = await HandLandmarker.createFromOptions(fileset, makeOpts('CPU'));
    }
  }

  private sampleBrightness(nowMs: number): number {
    if (!this.video || !this.lumCtx || this.video.readyState < 2) return this.currentBrightness;
    if (nowMs - this.lastBrightnessSampleAt < 250) return this.currentBrightness;
    this.lastBrightnessSampleAt = nowMs;

    try {
      this.lumCtx.drawImage(this.video, 0, 0, 32, 24);
      const data = this.lumCtx.getImageData(0, 0, 32, 24).data;
      let sum = 0;
      const pixels = data.length / 4;
      for (let i = 0; i < data.length; i += 4) {
        sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      }
      this.currentBrightness = Math.round(sum / pixels);
    } catch {
      // Ignore transient frame read failures
    }
    return this.currentBrightness;
  }

  public detectFrame(leftHanded: boolean): HandFrameResult | null {
    if (!this.landmarker || !this.video || this.video.readyState < 2) return null;
    const nowMs = performance.now();
    const brightness = this.sampleBrightness(nowMs);
    const lowLight = brightness < LOW_LIGHT_THRESHOLD;

    if (this.video.currentTime === this.lastVideoTime) {
      return null;
    }
    this.lastVideoTime = this.video.currentTime;

    let res;
    try {
      res = this.landmarker.detectForVideo(this.video, nowMs);
    } catch {
      return null;
    }

    const rawList: TrackedHand[] = (res.landmarks || []).map((lm, idx) => {
      const cat = res.handednesses?.[idx]?.[0];
      const categoryName = cat?.categoryName;
      const handedness =
        categoryName === 'Left' || categoryName === 'Right' ? categoryName : undefined;
      return {
        lm,
        x: 1 - lm[0].x,
        y: lm[0].y,
        span: handSpan(lm),
        handedness,
        score: cat?.score,
      };
    });

    const hands = this.assignSlots(rawList, leftHanded);
    this.drawOverlay(hands, leftHanded);

    return { hands, brightness, lowLight };
  }

  private assignSlots(rawList: TrackedHand[], leftHanded: boolean): DualHands {
    let move: TrackedHand | null = null;
    let cast: TrackedHand | null = null;

    if (rawList.length === 2) {
      const sorted = [...rawList].sort((a, b) => a.x - b.x);
      const userLeft = sorted[0];
      const userRight = sorted[1];
      move = leftHanded ? userRight : userLeft;
      cast = leftHanded ? userLeft : userRight;
    } else if (rawList.length === 1) {
      const h = rawList[0];
      const isUsersRight = h.handedness ? h.handedness === 'Left' : h.x >= 0.5;
      const isCastHand = leftHanded ? !isUsersRight : isUsersRight;
      if (isCastHand) cast = h;
      else move = h;
    }

    return { move, cast, count: rawList.length };
  }

  private drawOverlay(hands: DualHands, leftHanded: boolean): void {
    const ctx = this.ovCtx;
    const canvas = this.overlayCanvas;
    if (!ctx || !canvas) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const drawOne = (hand: TrackedHand | null, color: string, label: string) => {
      if (!hand) return;
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 2;

      for (let i = 0; i < HAND_BONES.length; i++) {
        const [s, e] = HAND_BONES[i];
        ctx.beginPath();
        ctx.moveTo(hand.lm[s].x * w, hand.lm[s].y * h);
        ctx.lineTo(hand.lm[e].x * w, hand.lm[e].y * h);
        ctx.stroke();
      }

      for (let i = 0; i < hand.lm.length; i++) {
        ctx.beginPath();
        ctx.arc(hand.lm[i].x * w, hand.lm[i].y * h, i === 8 || i === 4 ? 3.5 : 2, 0, Math.PI * 2);
        ctx.fill();
      }

      const lx = hand.lm[0].x * w;
      const ly = Math.min(h - 8, hand.lm[0].y * h + 16);
      ctx.save();
      ctx.translate(lx, ly);
      ctx.scale(-1, 1);
      ctx.font = 'bold 12px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(10,5,19,0.85)';
      ctx.fillText(label, 1, 1);
      ctx.fillStyle = color;
      ctx.fillText(label, 0, 0);
      ctx.restore();
    };

    drawOne(hands.move, '#e9c46a', leftHanded ? 'MOVE (R)' : 'MOVE (L)');
    drawOne(hands.cast, '#9ad1ff', leftHanded ? 'CAST (L)' : 'CAST (R)');
  }

  public stopStream(): void {
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.video) {
      this.video.pause();
      this.video.srcObject = null;
    }
    if (this.ovCtx && this.overlayCanvas) {
      this.ovCtx.clearRect(0, 0, this.overlayCanvas.width, this.overlayCanvas.height);
    }
  }

  public dispose(): void {
    this.stopStream();
    if (this.landmarker) {
      try {
        this.landmarker.close();
      } catch {
        // Ignore close errors
      }
      this.landmarker = null;
    }
  }
}
