import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeSignal, encodeSignal } from './lanMultiplayer';

test('LAN WebRTC signal encoder/decoder round-trips AG1 offer and AG2 answer', () => {
  const offer = { type: 'offer' as RTCSdpType, sdp: 'v=0\r\no=- 123 2 IN IP4 192.168.43.1\r\n' };
  const encoded = encodeSignal('AG1', offer);
  assert.ok(encoded.startsWith('AG1:'));
  const decoded = decodeSignal(encoded, 'AG1');
  assert.deepEqual(decoded, offer);

  assert.throws(() => decodeSignal(encoded, 'AG2'), /Invalid Guest Answer/);
  assert.throws(() => decodeSignal('BAD:123', 'AG1'), /Invalid Host Offer/);
});
