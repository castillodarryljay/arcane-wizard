import type { SpellId } from './spellRules';
import type { LanConnectionState, MageClassId } from './types';

export type LanRole = 'host' | 'guest';

export type LanMessage =
  | { type: 'hello'; mageClass: MageClassId }
  | { type: 'state'; x: number; z: number; shield: boolean; charge: number; hp: number }
  | { type: 'cast'; spellId: SpellId; ox: number; oy: number; oz: number; dx: number; dy: number; dz: number; mageClass: MageClassId }
  | { type: 'hit'; damage: number; heavy: boolean }
  | { type: 'ko' }
  | { type: 'rematch' }
  | { type: 'bye' };

interface SignalPayload {
  type: RTCSdpType;
  sdp: string;
}

export function encodeSignal(prefix: 'AG1' | 'AG2', desc: RTCSessionDescriptionInit): string {
  const payload: SignalPayload = {
    type: desc.type || 'offer',
    sdp: desc.sdp || '',
  };
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return `${prefix}:${btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
}

export function decodeSignal(raw: string, expectedPrefix: 'AG1' | 'AG2'): RTCSessionDescriptionInit {
  const trimmed = raw.trim();
  const matchPrefix = `${expectedPrefix}:`;
  if (!trimmed.startsWith(matchPrefix)) {
    throw new Error(
      expectedPrefix === 'AG1'
        ? 'Invalid Host Offer code (must start with AG1:).'
        : 'Invalid Guest Answer code (must start with AG2:).',
    );
  }
  const b64 = trimmed.slice(matchPrefix.length).replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '==='.slice((b64.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const json = new TextDecoder().decode(bytes);
  const parsed = JSON.parse(json) as Partial<SignalPayload>;
  if (!parsed.type || !parsed.sdp) {
    throw new Error('Signal code is missing SDP session data.');
  }
  return { type: parsed.type, sdp: parsed.sdp };
}

function waitForIceGathering(pc: RTCPeerConnection, timeoutMs = 1500): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      pc.removeEventListener('icegatheringstatechange', onChange);
      window.clearTimeout(timer);
      resolve();
    };
    const onChange = () => {
      if (pc.iceGatheringState === 'complete') finish();
    };
    pc.addEventListener('icegatheringstatechange', onChange);
    const timer = window.setTimeout(finish, timeoutMs);
  });
}

export interface LanCallbacks {
  onStateChange: (state: LanConnectionState, detail?: string) => void;
  onMessage: (msg: LanMessage) => void;
}

/**
 * Serverless LAN / Hotspot 1v1 WebRTC DataChannel manager.
 * Uses `iceServers: []` so peers connect directly over local Wi-Fi or phone hotspot
 * with zero internet connection or external signaling server.
 */
export class LanMultiplayer {
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private role: LanRole | null = null;
  private state: LanConnectionState = 'idle';
  private readonly callbacks: LanCallbacks;

  constructor(callbacks: LanCallbacks) {
    this.callbacks = callbacks;
  }

  public getState(): LanConnectionState {
    return this.state;
  }

  public getRole(): LanRole | null {
    return this.role;
  }

  public isConnected(): boolean {
    return this.state === 'connected' && this.dc?.readyState === 'open';
  }

  private setState(next: LanConnectionState, detail?: string): void {
    this.state = next;
    this.callbacks.onStateChange(next, detail);
  }

  private createPeer(): RTCPeerConnection {
    this.close(false);
    // Direct LAN/Hotspot host candidates — works completely offline!
    const pc = new RTCPeerConnection({ iceServers: [] });
    pc.onconnectionstatechange = () => {
      const s = pc.connectionState;
      if (s === 'connected') {
        this.setState('connected');
      } else if (s === 'failed' || s === 'disconnected' || s === 'closed') {
        if (this.state === 'connected') {
          this.setState('disconnected', 'Peer disconnected from hotspot/LAN.');
        }
      }
    };
    this.pc = pc;
    return pc;
  }

  private attachDataChannel(dc: RTCDataChannel): void {
    this.dc = dc;
    dc.onopen = () => {
      this.setState('connected');
    };
    dc.onclose = () => {
      if (this.state === 'connected') {
        this.setState('disconnected', 'Data channel closed.');
      }
    };
    dc.onerror = () => {
      this.setState('error', 'WebRTC connection error on local network.');
    };
    dc.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as LanMessage;
        if (msg && typeof msg === 'object' && 'type' in msg) {
          this.callbacks.onMessage(msg);
        }
      } catch {
        // Ignore malformed packets
      }
    };
  }

  /**
   * Host generates an Offer code (`AG1:...`) containing local LAN ICE candidates.
   */
  public async createHostOffer(): Promise<string> {
    if (typeof RTCPeerConnection === 'undefined') {
      this.setState('error', 'WebRTC is not supported in this browser.');
      throw new Error('WebRTC is not supported in this browser.');
    }
    this.role = 'host';
    this.setState('hosting', 'Gathering local hotspot/LAN candidates...');
    const pc = this.createPeer();
    const dc = pc.createDataChannel('arcane-duel', { ordered: true });
    this.attachDataChannel(dc);

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await waitForIceGathering(pc);

    if (!pc.localDescription) {
      throw new Error('Failed to generate local WebRTC offer.');
    }
    this.setState('awaiting_answer', 'Share Offer code with Player 2, then paste their Answer code.');
    return encodeSignal('AG1', pc.localDescription);
  }

  /**
   * Host applies the Guest's Answer code (`AG2:...`) to finalize the P2P link.
   */
  public async acceptGuestAnswer(answerCode: string): Promise<void> {
    if (!this.pc || this.role !== 'host') {
      throw new Error('Create a Host Offer first.');
    }
    const answerDesc = decodeSignal(answerCode, 'AG2');
    await this.pc.setRemoteDescription(answerDesc);
  }

  /**
   * Guest consumes the Host's Offer code (`AG1:...`) and returns an Answer code (`AG2:...`).
   */
  public async joinWithOffer(offerCode: string): Promise<string> {
    if (typeof RTCPeerConnection === 'undefined') {
      this.setState('error', 'WebRTC is not supported in this browser.');
      throw new Error('WebRTC is not supported in this browser.');
    }
    this.role = 'guest';
    this.setState('joining', 'Reading Host Offer...');
    const offerDesc = decodeSignal(offerCode, 'AG1');
    const pc = this.createPeer();

    pc.ondatachannel = (ev) => {
      this.attachDataChannel(ev.channel);
    };

    await pc.setRemoteDescription(offerDesc);
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await waitForIceGathering(pc);

    if (!pc.localDescription) {
      throw new Error('Failed to generate local WebRTC answer.');
    }
    this.setState('joining', 'Send this Answer code back to Host to connect.');
    return encodeSignal('AG2', pc.localDescription);
  }

  public send(msg: LanMessage): void {
    if (!this.dc || this.dc.readyState !== 'open') return;
    try {
      this.dc.send(JSON.stringify(msg));
    } catch {
      // Ignore transient send errors
    }
  }

  public close(notify = true): void {
    if (this.dc) {
      try {
        if (notify && this.dc.readyState === 'open') {
          this.dc.send(JSON.stringify({ type: 'bye' } satisfies LanMessage));
        }
        this.dc.close();
      } catch {
        // Ignore
      }
      this.dc = null;
    }
    if (this.pc) {
      try {
        this.pc.close();
      } catch {
        // Ignore
      }
      this.pc = null;
    }
    if (notify) {
      this.role = null;
      this.setState('idle');
    }
  }
}
