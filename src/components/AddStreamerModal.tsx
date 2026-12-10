import React, { useEffect, useState } from 'react';
import { fetchKickChannel } from '../lib/kickApi';
import { KickStreamItem, Language } from '../types';
import { TRANSLATIONS } from '../i18n/translations';
import { CloseIcon, PlusIcon } from './icons/CustomIcons';

interface AddStreamerModalProps {
  open: boolean;
  lang: Language;
  onClose: () => void;
  onAdd: (channel: KickStreamItem) => Promise<void>;
}

export const AddStreamerModal: React.FC<AddStreamerModalProps> = ({
  open,
  lang,
  onClose,
  onAdd,
}) => {
  const t = TRANSLATIONS[lang];
  const [username, setUsername] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const clean = username.trim().replace(/^@/, '');
    if (!/^[a-zA-Z0-9_-]{1,50}$/.test(clean)) {
      setError(
        lang === 'ar'
          ? 'يرجى إدخال اسم مستخدم صحيح بالأحرف الإنجليزية والأرقام فقط.'
          : 'Please enter a valid Kick username (letters, numbers, _ or -).'
      );
      return;
    }

    setLoading(true);
    try {
      const { channel } = await fetchKickChannel(clean);
      await onAdd(channel);
      setUsername('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر التحقق من القناة');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.usernamePromptTitle}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#12042B]/75 rf-glass p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-3xl border border-purple-300/25 bg-white dark:bg-[#230E48] text-purple-950 dark:text-white p-6 shadow-2xl shadow-purple-950/60 rf-enter space-y-4"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <PlusIcon className="w-6 h-6 text-purple-700 dark:text-purple-300" />
            <h3 className="font-display-rf text-lg font-bold">{t.usernamePromptTitle}</h3>
          </div>
          <button
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl hover:bg-purple-500/15"
            aria-label={t.close}
          >
            <CloseIcon className="w-5 h-5" />
          </button>
        </div>

        <p className="text-sm text-purple-800/80 dark:text-purple-200/80 leading-relaxed">
          {t.usernamePromptDesc}
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder={lang === 'ar' ? 'اسم قناة Kick.com...' : 'Kick.com channel username...'}
              dir="ltr"
              autoFocus
              className="w-full px-4 py-3 rounded-2xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20 text-sm focus:outline-none focus:border-purple-400"
            />
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-400/30 text-xs text-rose-700 dark:text-rose-200">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] px-4 py-2 rounded-xl rf-surface-soft text-xs font-semibold hover:bg-purple-500/15"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              disabled={loading}
              className="min-h-[42px] px-5 py-2 rounded-xl rf-btn-primary text-xs font-semibold disabled:opacity-60"
            >
              {loading ? (lang === 'ar' ? 'جاري التحقق...' : 'Verifying...') : t.verifyAndAdd}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
