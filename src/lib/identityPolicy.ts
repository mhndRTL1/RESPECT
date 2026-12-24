export const FOUNDER_ADMIN_EMAIL = 'respect.mhnd@gmail.com';
export const USERNAME_COOLDOWN_MS = 48 * 60 * 60 * 1000; // 48 hours (once every 2 days)
export const USERNAME_MAX_CHANGES = 1;

export function isFounderEmail(email?: string | null): boolean {
  return (email || '').trim().toLowerCase() === FOUNDER_ADMIN_EMAIL;
}

export function getHandleCooldownState(
  handleChangedAtMs: number | null | undefined,
  email?: string | null,
  nowMs: number = Date.now()
): {
  isExempt: boolean;
  canChange: boolean;
  remaining: number;
  msLeft: number;
  expired: boolean;
} {
  if (isFounderEmail(email)) {
    return {
      isExempt: true,
      canChange: true,
      remaining: USERNAME_MAX_CHANGES,
      msLeft: 0,
      expired: true,
    };
  }
  if (!handleChangedAtMs || !Number.isFinite(handleChangedAtMs)) {
    return {
      isExempt: false,
      canChange: true,
      remaining: USERNAME_MAX_CHANGES,
      msLeft: 0,
      expired: true,
    };
  }
  const expiresAt = handleChangedAtMs + USERNAME_COOLDOWN_MS;
  if (nowMs >= expiresAt) {
    return {
      isExempt: false,
      canChange: true,
      remaining: USERNAME_MAX_CHANGES,
      msLeft: 0,
      expired: true,
    };
  }
  return {
    isExempt: false,
    canChange: false,
    remaining: 0,
    msLeft: expiresAt - nowMs,
    expired: false,
  };
}

export function formatCooldownDuration(msRemaining: number, lang: 'ar' | 'en' = 'ar'): string {
  const totalSec = Math.max(0, Math.floor(msRemaining / 1000));
  const days = Math.floor(totalSec / 86400);
  const hrs = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (lang === 'ar') {
    if (days > 0) {
      return `${days} ي ${hrs} س ${String(mins).padStart(2, '0')} د`;
    }
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  if (days > 0) {
    return `${days}d ${hrs}h ${String(mins).padStart(2, '0')}m`;
  }
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function isAllowedProfileImageUrl(url: string): boolean {
  const clean = url.trim();
  if (!clean) return true;
  if (clean.length > 500) return false;
  if (clean.startsWith('https://')) return true;
  if (/^\/api\/media\/[a-zA-Z0-9_-]{3,80}$/.test(clean)) return true;
  return false;
}
