import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Radio, Wifi, X } from 'lucide-react';
import type { LanConnectionState } from '../game/types';

interface LanMultiplayerModalProps {
  lanState: LanConnectionState;
  lanDetail: string | null;
  offerCode: string;
  answerCode: string;
  onCreateOffer: () => Promise<void>;
  onAcceptAnswer: (answer: string) => Promise<void>;
  onJoinOffer: (offer: string) => Promise<void>;
  onStartLanMatch: (useCamera: boolean) => void;
  onClose: () => void;
}

export function LanMultiplayerModal({
  lanState,
  lanDetail,
  offerCode,
  answerCode,
  onCreateOffer,
  onAcceptAnswer,
  onJoinOffer,
  onStartLanMatch,
  onClose,
}: LanMultiplayerModalProps) {
  const [tab, setTab] = useState<'host' | 'join'>('host');
  const [pastedOffer, setPastedOffer] = useState('');
  const [pastedAnswer, setPastedAnswer] = useState('');
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState<'offer' | 'answer' | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const activeCode = tab === 'host' ? offerCode : answerCode;

  useEffect(() => {
    let cancelled = false;
    if (!activeCode) {
      setQrUrl(null);
      return;
    }
    void QRCode.toDataURL(activeCode, {
      margin: 1,
      width: 196,
      color: { dark: '#120920', light: '#f4e9ff' },
    })
      .then((url) => {
        if (!cancelled) setQrUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeCode]);

  const copyText = async (text: string, kind: 'offer' | 'answer') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
      window.setTimeout(() => setCopied(null), 1800);
    } catch {
      setLocalError('Clipboard copy failed — select and copy the code manually.');
    }
  };

  const handleHost = async () => {
    setLocalError(null);
    setBusy(true);
    try {
      await onCreateOffer();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleAccept = async () => {
    if (!pastedAnswer.trim()) {
      setLocalError('Paste Player 2’s AG2: answer code first.');
      return;
    }
    setLocalError(null);
    setBusy(true);
    try {
      await onAcceptAnswer(pastedAnswer.trim());
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async () => {
    if (!pastedOffer.trim()) {
      setLocalError('Paste Host’s AG1: offer code first.');
      return;
    }
    setLocalError(null);
    setBusy(true);
    try {
      await onJoinOffer(pastedOffer.trim());
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4"
      style={{ background: 'rgba(10, 5, 19, 0.92)' }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="lan-title"
    >
      <div
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-lg border p-6 shadow-2xl"
        style={{ background: 'var(--surface-strong)', borderColor: 'rgba(233,196,106,0.5)' }}
      >
        <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: 'rgba(233,196,106,0.2)' }}>
          <div className="flex items-center gap-2">
            <Wifi size={18} color="#e9c46a" />
            <h2 id="lan-title" className="text-xl uppercase tracking-wider" style={{ color: 'var(--gold)' }}>
              LAN / Hotspot 1v1
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close LAN multiplayer modal"
            className="cursor-pointer rounded border p-1.5"
            style={{ borderColor: 'rgba(233,196,106,0.3)', background: 'rgba(0,0,0,0.3)', color: 'var(--text)' }}
          >
            <X size={16} />
          </button>
        </div>

        <p className="mt-3 text-xs leading-relaxed" style={{ color: 'var(--text-dim)' }}>
          Connect both devices to the same Wi-Fi or phone hotspot (no internet required). Pair directly over WebRTC by exchanging a Host Offer and Guest Answer code.
        </p>

        {/* Connected State */}
        {lanState === 'connected' ? (
          <div className="mt-5 rounded border p-4 text-center" style={{ borderColor: 'rgba(102,255,204,0.55)', background: 'rgba(18,74,62,0.35)' }}>
            <div className="flex items-center justify-center gap-2 text-base font-medium" style={{ color: 'var(--shield)' }}>
              <Radio size={18} />
              <span>Peer Connected on Local Network</span>
            </div>
            <p className="mt-1 text-xs" style={{ color: 'var(--text-dim)' }}>
              Direct P2P WebRTC link active. Choose your controls to begin the duel.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => onStartLanMatch(true)}
                className="cursor-pointer rounded border-2 px-4 py-2 text-sm font-medium"
                style={{ borderColor: 'var(--gold)', background: 'rgba(110,68,198,0.9)', color: '#fff' }}
              >
                Start with Webcam
              </button>
              <button
                type="button"
                onClick={() => onStartLanMatch(false)}
                className="cursor-pointer rounded border px-4 py-2 text-sm"
                style={{ borderColor: 'rgba(233,196,106,0.5)', background: 'rgba(20,10,38,0.85)', color: 'var(--gold)' }}
              >
                Start with Keyboard/Mouse
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Host / Join tabs */}
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setTab('host');
                  setLocalError(null);
                }}
                className="cursor-pointer rounded border py-2 text-sm font-medium"
                style={{
                  borderColor: tab === 'host' ? 'var(--gold)' : 'rgba(233,196,106,0.25)',
                  background: tab === 'host' ? 'rgba(110,68,198,0.6)' : 'rgba(0,0,0,0.3)',
                  color: tab === 'host' ? '#fff' : 'var(--text-dim)',
                }}
              >
                Host Match (P1)
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('join');
                  setLocalError(null);
                }}
                className="cursor-pointer rounded border py-2 text-sm font-medium"
                style={{
                  borderColor: tab === 'join' ? 'var(--gold)' : 'rgba(233,196,106,0.25)',
                  background: tab === 'join' ? 'rgba(110,68,198,0.6)' : 'rgba(0,0,0,0.3)',
                  color: tab === 'join' ? '#fff' : 'var(--text-dim)',
                }}
              >
                Join Match (P2)
              </button>
            </div>

            {tab === 'host' ? (
              <div className="mt-4 space-y-4 text-xs">
                <div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleHost()}
                    className="w-full cursor-pointer rounded border-2 py-2.5 text-sm font-medium disabled:opacity-60"
                    style={{ borderColor: 'var(--gold)', background: 'rgba(110,68,198,0.85)', color: '#fff' }}
                  >
                    {offerCode ? 'Regenerate Offer Code' : busy ? 'Creating Offer…' : '1. Generate Host Offer Code'}
                  </button>
                </div>

                {offerCode && (
                  <div className="space-y-2 rounded border p-3" style={{ borderColor: 'rgba(233,196,106,0.3)', background: 'rgba(0,0,0,0.32)' }}>
                    <div className="flex items-center justify-between">
                      <span className="uppercase tracking-wider" style={{ color: 'var(--gold)' }}>
                        Share with Player 2
                      </span>
                      <button
                        type="button"
                        onClick={() => void copyText(offerCode, 'offer')}
                        className="flex cursor-pointer items-center gap-1 rounded border px-2 py-1 text-[11px]"
                        style={{ borderColor: 'rgba(233,196,106,0.4)', color: 'var(--gold)' }}
                      >
                        {copied === 'offer' ? <Check size={12} /> : <Copy size={12} />}
                        {copied === 'offer' ? 'Copied' : 'Copy Code'}
                      </button>
                    </div>
                    <textarea
                      readOnly
                      value={offerCode}
                      rows={3}
                      aria-label="Host Offer Code"
                      className="w-full rounded border p-2 font-mono text-[10px] outline-none"
                      style={{ background: '#0b0516', borderColor: 'rgba(255,255,255,0.16)', color: '#e9c46a' }}
                    />
                    {qrUrl && (
                      <div className="flex justify-center pt-1">
                        <img src={qrUrl} alt="Host Offer QR code" className="h-36 w-36 rounded border border-amber-300/40" />
                      </div>
                    )}
                  </div>
                )}

                {offerCode && (
                  <div className="space-y-2">
                    <label htmlFor="guest-answer-input" className="block uppercase tracking-wider" style={{ color: 'var(--text-dim)' }}>
                      2. Paste Player 2&apos;s Answer Code (AG2:...)
                    </label>
                    <textarea
                      id="guest-answer-input"
                      value={pastedAnswer}
                      onChange={(e) => setPastedAnswer(e.target.value)}
                      rows={3}
                      placeholder="AG2:..."
                      className="w-full rounded border p-2 font-mono text-[10px] outline-none"
                      style={{ background: '#0b0516', borderColor: 'rgba(233,196,106,0.35)', color: '#f3ecff' }}
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleAccept()}
                      className="w-full cursor-pointer rounded border py-2 text-sm font-medium disabled:opacity-60"
                      style={{ borderColor: 'var(--shield)', background: 'rgba(20,90,74,0.75)', color: '#e0fff5' }}
                    >
                      Connect to Player 2
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-4 space-y-4 text-xs">
                <div className="space-y-2">
                  <label htmlFor="host-offer-input" className="block uppercase tracking-wider" style={{ color: 'var(--text-dim)' }}>
                    1. Paste Host&apos;s Offer Code (AG1:...)
                  </label>
                  <textarea
                    id="host-offer-input"
                    value={pastedOffer}
                    onChange={(e) => setPastedOffer(e.target.value)}
                    rows={3}
                    placeholder="AG1:..."
                    className="w-full rounded border p-2 font-mono text-[10px] outline-none"
                    style={{ background: '#0b0516', borderColor: 'rgba(233,196,106,0.35)', color: '#f3ecff' }}
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleJoin()}
                    className="w-full cursor-pointer rounded border-2 py-2.5 text-sm font-medium disabled:opacity-60"
                    style={{ borderColor: 'var(--gold)', background: 'rgba(110,68,198,0.85)', color: '#fff' }}
                  >
                    {busy ? 'Generating Answer…' : 'Generate Answer Code'}
                  </button>
                </div>

                {answerCode && (
                  <div className="space-y-2 rounded border p-3" style={{ borderColor: 'rgba(233,196,106,0.3)', background: 'rgba(0,0,0,0.32)' }}>
                    <div className="flex items-center justify-between">
                      <span className="uppercase tracking-wider" style={{ color: 'var(--gold)' }}>
                        2. Send Answer Back to Host
                      </span>
                      <button
                        type="button"
                        onClick={() => void copyText(answerCode, 'answer')}
                        className="flex cursor-pointer items-center gap-1 rounded border px-2 py-1 text-[11px]"
                        style={{ borderColor: 'rgba(233,196,106,0.4)', color: 'var(--gold)' }}
                      >
                        {copied === 'answer' ? <Check size={12} /> : <Copy size={12} />}
                        {copied === 'answer' ? 'Copied' : 'Copy Code'}
                      </button>
                    </div>
                    <textarea
                      readOnly
                      value={answerCode}
                      rows={3}
                      aria-label="Guest Answer Code"
                      className="w-full rounded border p-2 font-mono text-[10px] outline-none"
                      style={{ background: '#0b0516', borderColor: 'rgba(255,255,255,0.16)', color: '#9ad1ff' }}
                    />
                    {qrUrl && (
                      <div className="flex justify-center pt-1">
                        <img src={qrUrl} alt="Guest Answer QR code" className="h-36 w-36 rounded border border-sky-300/40" />
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {(localError || (lanState === 'error' && lanDetail)) && (
              <div
                className="mt-4 rounded border px-3 py-2 text-xs"
                style={{ borderColor: 'rgba(255,130,140,0.65)', background: 'rgba(65,16,28,0.9)', color: '#ffd6da' }}
                role="alert"
              >
                {localError || lanDetail}
              </div>
            )}

            {lanDetail && lanState !== 'error' && (
              <div className="mt-3 text-center text-[11px]" style={{ color: 'var(--text-dim)' }}>
                {lanDetail}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
