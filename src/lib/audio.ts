// مولد المؤثرات الصوتية الهادئة عبر Web Audio API (< 0.3 ثانية بدون ملفات خارجية)
export type SoundEffectType = 'settings' | 'add' | 'notify';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function playUISound(type: SoundEffectType, enabled = true, volume = 0.35): void {
  if (!enabled || volume <= 0) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const masterGain = ctx.createGain();
    const clampedVol = Math.min(0.4, Math.max(0.02, volume * 0.22));
    masterGain.connect(ctx.destination);

    if (type === 'settings') {
      // نقرة زجاجية هادئة تشبه أصوات iOS
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(760, now + 0.12);
      masterGain.gain.setValueAtTime(0.001, now);
      masterGain.gain.linearRampToValueAtTime(clampedVol, now + 0.015);
      masterGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(masterGain);
      osc.start(now);
      osc.stop(now + 0.17);
    } else if (type === 'add') {
      // نغمة صاعدة مزدوجة خفيفة
      const osc1 = ctx.createOscillator();
      osc1.type = 'triangle';
      osc1.frequency.setValueAtTime(587.33, now);
      osc1.frequency.setValueAtTime(880, now + 0.08);
      masterGain.gain.setValueAtTime(0.001, now);
      masterGain.gain.linearRampToValueAtTime(clampedVol, now + 0.02);
      masterGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc1.connect(masterGain);
      osc1.start(now);
      osc1.stop(now + 0.25);
    } else {
      // نغمة إشعار ناعمة
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(784, now);
      osc.frequency.setValueAtTime(1046.5, now + 0.09);
      masterGain.gain.setValueAtTime(0.001, now);
      masterGain.gain.linearRampToValueAtTime(clampedVol * 1.1, now + 0.02);
      masterGain.gain.exponentialRampToValueAtTime(0.001, now + 0.27);
      osc.connect(masterGain);
      osc.start(now);
      osc.stop(now + 0.28);
    }
  } catch {
    // تجاهل أي قيود تشغيل تلقائي في المتصفح
  }
}
