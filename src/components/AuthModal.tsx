import React, { useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import { Language } from '../types';
import { TRANSLATIONS } from '../i18n/translations';
import { CloseIcon, ShieldIcon } from './icons/CustomIcons';

interface AuthModalProps {
  open: boolean;
  lang: Language;
  allowRegistration?: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  lang,
  allowRegistration = true,
  onClose,
  onSuccess,
}) => {
  const t = TRANSLATIONS[lang];
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleGoogleLogin = async () => {
    setErrorMsg('');
    setLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
      onSuccess();
      onClose();
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const msg = err instanceof Error ? err.message : String(err);
      if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : 'respect-self.vercel.app';
        setErrorMsg(
          lang === 'ar'
            ? `النطاق (${host}) غير مضاف بعد في قائمة Authorized Domains داخل Firebase Console → Authentication → Settings.`
            : `Domain (${host}) is not yet added to Authorized Domains in Firebase Console → Authentication → Settings.`
        );
      } else {
        setErrorMsg(
          lang === 'ar'
            ? `تعذر تسجيل الدخول عبر Google: ${msg}`
            : `Google sign-in failed: ${msg}`
        );
      }
    } finally {
      setLoading(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!email.trim() || password.length < 6) {
      setErrorMsg(
        lang === 'ar'
          ? 'يرجى إدخال بريد صحيح وكلمة مرور لا تقل عن 6 أحرف.'
          : 'Please provide a valid email and a password of at least 6 characters.'
      );
      return;
    }

    setLoading(true);
    try {
      if (mode === 'signup') {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (displayName.trim()) {
          await updateProfile(cred.user, { displayName: displayName.trim().slice(0, 60) });
        }
        await sendEmailVerification(cred.user).catch(() => {});
        setInfoMsg(
          lang === 'ar'
            ? 'تم إنشاء حسابك وإرسال رابط التفعيل إلى بريدك الإلكتروني.'
            : 'Account created! Check your inbox for a verification link.'
        );
        onSuccess();
        window.setTimeout(() => onClose(), 1200);
        return;
      } else {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      }
      onSuccess();
      onClose();
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/operation-not-allowed') {
        setErrorMsg(
          lang === 'ar'
            ? 'تسجيل البريد/كلمة المرور غير مفعل بعد في Firebase Console (Authentication → Sign-in method → Email/Password). يمكنك الدخول فوراً عبر Google.'
            : 'Email/Password provider is not enabled yet in Firebase Console. Use Google Sign-In for instant access.'
        );
      } else {
        setErrorMsg(
          lang === 'ar'
            ? 'بيانات الدخول غير صحيحة أو الحساب غير موجود.'
            : 'Invalid credentials or account does not exist.'
        );
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.signIn}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#12042B]/75 rf-glass p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-3xl border border-purple-300/25 bg-white dark:bg-[#230E48] text-purple-950 dark:text-white p-6 md:p-7 shadow-2xl shadow-purple-950/60 rf-enter space-y-5"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ShieldIcon className="w-6 h-6 text-purple-700 dark:text-purple-300" />
            <h2 className="font-display-rf text-xl font-bold">{t.signIn}</h2>
          </div>
          <button
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl hover:bg-purple-500/15 transition-colors"
            aria-label={t.close}
          >
            <CloseIcon className="w-5 h-5" />
          </button>
        </div>

        <button
          onClick={handleGoogleLogin}
          disabled={loading}
          className="w-full min-h-[46px] px-4 py-3 rounded-2xl rf-btn-primary font-semibold text-sm flex items-center justify-center gap-3 disabled:opacity-60"
        >
          <span className="w-5 h-5 rounded-full bg-white text-purple-700 font-bold text-xs flex items-center justify-center">
            G
          </span>
          <span>{t.signInGoogle}</span>
        </button>

        <div className="flex items-center gap-3 text-xs text-purple-700/70 dark:text-purple-200/70">
          <div className="h-px flex-1 bg-purple-200/70 dark:bg-purple-300/15" />
          <span>{lang === 'ar' ? 'أو بالبريد الإلكتروني' : 'Or with Email'}</span>
          <div className="h-px flex-1 bg-purple-200/70 dark:bg-purple-300/15" />
        </div>

        <form onSubmit={handleEmailAuth} className="space-y-3.5">
          {mode === 'signup' && (
            <div>
              <label className="block text-xs font-medium mb-1 text-purple-800/80 dark:text-purple-200/80">
                {t.displayNameLabel}
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={60}
                className="w-full px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20 text-sm focus:outline-none focus:border-purple-400"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium mb-1 text-purple-800/80 dark:text-purple-200/80">
              {t.emailLabel}
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              dir="ltr"
              className="w-full px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20 text-sm focus:outline-none focus:border-purple-400"
            />
          </div>

          <div>
            <label className="block text-xs font-medium mb-1 text-purple-800/80 dark:text-purple-200/80">
              {t.passwordLabel}
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
              dir="ltr"
              className="w-full px-3.5 py-2.5 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20 text-sm focus:outline-none focus:border-purple-400"
            />
          </div>

          {infoMsg && (
            <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-xs text-emerald-700 dark:text-emerald-200 leading-relaxed">
              {infoMsg}
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-400/30 text-xs text-rose-700 dark:text-rose-200 leading-relaxed">
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[44px] py-2.5 rounded-xl bg-purple-950 dark:bg-purple-700/60 hover:bg-purple-900 dark:hover:bg-purple-600/80 text-white text-sm font-semibold transition-colors disabled:opacity-60"
          >
            {mode === 'signin' ? t.signInEmail : t.createAccount}
          </button>
        </form>

        <div className="text-center">
          {allowRegistration ? (
            <button
              type="button"
              onClick={() => {
                setMode(mode === 'signin' ? 'signup' : 'signin');
                setErrorMsg('');
              }}
              className="text-xs font-medium text-purple-700 dark:text-purple-300 hover:underline"
            >
              {mode === 'signin'
                ? lang === 'ar'
                  ? 'ليس لديك حساب؟ أنشئ حساباً جديداً'
                  : 'No account yet? Create one'
                : lang === 'ar'
                  ? 'لديك حساب بالفعل؟ سجّل الدخول'
                  : 'Already have an account? Sign in'}
            </button>
          ) : (
            <p className="text-xs text-purple-700/75 dark:text-purple-200/75">
              {lang === 'ar'
                ? 'تم إيقاف إنشاء الحسابات الجديدة مؤقتاً من قبل الإدارة.'
                : 'New account registration is currently paused by admins.'}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
