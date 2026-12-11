// محرك ذكي لفك حظر التشغيل التلقائي للصوت في المتصفحات (Safari / Chrome Mobile / Desktop)
// يلتقط أول تفاعل للمستخدم في الجلسة ويحافظ على فتح AudioContext وتفعيل الصوت تلقائياً لكل البثوث.

type UnlockListener = () => void;

class MediaUnlockerEngine {
  private unlocked = false;
  private installed = false;
  private listeners = new Set<UnlockListener>();
  private sharedCtx: AudioContext | null = null;

  public install(): void {
    if (this.installed || typeof window === 'undefined') return;
    this.installed = true;

    const handleGesture = () => {
      this.markUnlocked();
    };

    const events: Array<keyof WindowEventMap> = [
      'pointerdown',
      'touchstart',
      'mousedown',
      'keydown',
      'click',
    ];

    events.forEach((evt) => {
      window.addEventListener(evt, handleGesture, { passive: true, capture: true });
    });

    // إذا كان المتصفح يدعم userActivation (Chrome/Edge) فقد يكون مفعلاً بالفعل
    const navWithActivation = navigator as Navigator & {
      userActivation?: { hasBeenActive?: boolean; isActive?: boolean };
    };
    if (navWithActivation.userActivation?.hasBeenActive) {
      this.unlocked = true;
    }
  }

  public isUnlocked(): boolean {
    if (typeof navigator !== 'undefined') {
      const navWithActivation = navigator as Navigator & {
        userActivation?: { hasBeenActive?: boolean; isActive?: boolean };
      };
      if (navWithActivation.userActivation?.hasBeenActive || navWithActivation.userActivation?.isActive) {
        this.unlocked = true;
      }
    }
    return this.unlocked;
  }

  public markUnlocked(): void {
    const wasUnlocked = this.unlocked;
    this.unlocked = true;
    this.primeAudioContextSync();

    if (!wasUnlocked) {
      const snapshot = Array.from(this.listeners);
      snapshot.forEach((cb) => {
        try {
          cb();
        } catch {
          // تجاهل أي مستمع منفصل
        }
      });
    }
  }

  public primeAudioContextSync(): void {
    if (typeof window === 'undefined') return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!this.sharedCtx) {
        this.sharedCtx = new AudioCtx();
      }
      if (this.sharedCtx.state === 'suspended') {
        void this.sharedCtx.resume().catch(() => {});
      }
    } catch {
      // المتصفح قد يمنع AudioContext قبل التفاعل
    }
  }

  // تهيئة عنصر الفيديو بشكل متزامن داخل حدث النقر لتمرير توكن التنشيط إلى مرحلة MANIFEST_PARSED
  public primeVideoElementSync(video: HTMLVideoElement | null, volume = 0.85, shouldMute = false): void {
    if (!video) return;
    this.markUnlocked();
    try {
      video.muted = shouldMute;
      video.volume = Math.min(1, Math.max(0, volume));
      if (video.paused && (video.currentSrc || video.src)) {
        void video.play().catch(() => {});
      }
    } catch {
      // تجاهل
    }
  }

  public subscribeUnlock(listener: UnlockListener): () => void {
    this.install();
    if (this.isUnlocked()) {
      try {
        listener();
      } catch {
        // ignore
      }
    }
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}

export const mediaUnlocker = new MediaUnlockerEngine();
