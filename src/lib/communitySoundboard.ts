let sharedAudioCtx: AudioContext | null = null;

function getAudioCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export type SoundboardId = 'respect' | 'gg' | 'airhorn' | 'alert' | 'coin' | 'hype';

export const SOUNDBOARD_ITEMS: Array<{ id: SoundboardId; label: string; emoji: string }> = [
  { id: 'respect', label: 'Respect!', emoji: '👑' },
  { id: 'gg', label: 'GG', emoji: '⚡' },
  { id: 'airhorn', label: 'بوق الحماس', emoji: '📣' },
  { id: 'alert', label: 'تنبيه', emoji: '🔔' },
  { id: 'coin', label: 'نقاط', emoji: '🪙' },
  { id: 'hype', label: 'هايب', emoji: '🔥' },
];

export function playNotificationChime(): void {
  const ctx = getAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const notes = [660, 880];
  notes.forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now + idx * 0.09);
    gain.gain.setValueAtTime(0.001, now + idx * 0.09);
    gain.gain.exponentialRampToValueAtTime(0.11, now + idx * 0.09 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.09 + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + idx * 0.09);
    osc.stop(now + idx * 0.09 + 0.24);
  });
}

export function playSoundboardEffect(id: SoundboardId): void {
  const ctx = getAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  const tone = (freqStart: number, freqEnd: number, dur: number, type: OscillatorType = 'triangle', delay = 0, vol = 0.14) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now + delay);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + delay + dur);
    gain.gain.setValueAtTime(0.001, now + delay);
    gain.gain.exponentialRampToValueAtTime(vol, now + delay + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + delay);
    osc.stop(now + delay + dur + 0.02);
  };

  switch (id) {
    case 'respect':
      tone(440, 440, 0.12, 'triangle', 0);
      tone(554.37, 554.37, 0.12, 'triangle', 0.1);
      tone(659.25, 880, 0.28, 'sine', 0.2);
      break;
    case 'gg':
      tone(523.25, 659.25, 0.14, 'sine', 0);
      tone(659.25, 1046.5, 0.24, 'sine', 0.12);
      break;
    case 'airhorn':
      tone(340, 325, 0.34, 'sawtooth', 0, 0.09);
      tone(440, 425, 0.34, 'sawtooth', 0, 0.07);
      break;
    case 'alert':
      playNotificationChime();
      break;
    case 'coin':
      tone(987.77, 987.77, 0.09, 'square', 0, 0.07);
      tone(1318.51, 1318.51, 0.24, 'square', 0.09, 0.07);
      break;
    case 'hype':
      tone(220, 880, 0.35, 'sawtooth', 0, 0.08);
      break;
  }
}
