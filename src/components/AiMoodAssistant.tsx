import React, { useState } from 'react';
import { AiMoodRecommendation, requestAiMoodSuggestion } from '../lib/kickApi';
import { KickStreamItem, Language } from '../types';
import { TRANSLATIONS } from '../i18n/translations';
import { PlayIcon, SparkIcon } from './icons/CustomIcons';

interface AiMoodAssistantProps {
  streams: KickStreamItem[];
  lang: Language;
  onWatch: (channel: KickStreamItem) => void;
}

const MOOD_PRESETS: Record<Language, string[]> = {
  ar: ['حماس وأدرينالين', 'ضحك وسوالف', 'هدوء ورايق', 'منافسات ألعاب', 'تحديات IRL'],
  en: ['High Energy', 'Comedy & Chat', 'Chill & Cozy', 'Competitive Gaming', 'IRL Adventure'],
};

export const AiMoodAssistant: React.FC<AiMoodAssistantProps> = ({
  streams,
  lang,
  onWatch,
}) => {
  const t = TRANSLATIONS[lang];
  const [moodInput, setMoodInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<AiMoodRecommendation | null>(null);

  const runMoodMatch = async (moodText: string) => {
    const clean = moodText.trim();
    if (!clean || loading) return;
    setMoodInput(clean);
    setLoading(true);
    setErrorMsg(null);
    try {
      const rec = await requestAiMoodSuggestion({ mood: clean, lang, streams });
      setResult(rec);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : lang === 'ar'
            ? 'تعذر الاتصال بمساعد الذكاء الاصطناعي.'
            : 'Unable to reach AI assistant.'
      );
    } finally {
      setLoading(false);
    }
  };

  const matchedChannel = result
    ? streams.find((s) => s.slug === result.recommendedSlug) || null
    : null;

  const runnerUps = result
    ? result.runnerUpSlugs
        .map((slug) => streams.find((s) => s.slug === slug))
        .filter((s): s is KickStreamItem => Boolean(s))
    : [];

  return (
    <aside className="rf-surface rf-glass rounded-3xl p-5 sm:p-6 flex flex-col justify-between gap-4 h-full">
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-[#7A00FF] dark:text-[#C9A8FF]">
              <SparkIcon className="w-5 h-5 shrink-0" />
              <h2 className="font-display-rf text-lg font-extrabold text-[#170A2E] dark:text-white leading-snug">{t.aiMoodTitle}</h2>
            </div>
            <p className="text-xs text-[#4B2E7A] dark:text-[#D5C9EB] leading-relaxed">
              {t.aiMoodSubtitle}
            </p>
          </div>
        </div>

        {/* خيارات مزاج سريعة */}
        <div className="flex flex-wrap gap-1.5">
          {MOOD_PRESETS[lang].map((preset) => (
            <button
              key={preset}
              type="button"
              disabled={loading || streams.length === 0}
              onClick={() => runMoodMatch(preset)}
              className="min-h-[34px] px-3 py-1 rounded-xl rf-surface-soft hover:bg-purple-600 hover:text-white text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-50"
            >
              {preset}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            runMoodMatch(moodInput);
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            value={moodInput}
            onChange={(e) => setMoodInput(e.target.value)}
            maxLength={140}
            placeholder={t.aiMoodPlaceholder}
            className="flex-1 min-w-0 min-h-[42px] px-3.5 py-2 rounded-xl bg-purple-50/90 dark:bg-[#190836]/80 border border-purple-200/80 dark:border-purple-300/20 text-xs sm:text-sm focus:outline-none focus:border-purple-400"
          />
          <button
            type="submit"
            disabled={loading || !moodInput.trim() || streams.length === 0}
            className="min-h-[42px] px-4 py-2 rounded-xl rf-btn-primary text-xs font-bold whitespace-nowrap disabled:opacity-50"
          >
            {loading ? t.aiMoodSearching : t.aiMoodSubmit}
          </button>
        </form>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-400/30 text-xs text-rose-700 dark:text-rose-200 leading-relaxed">
            {errorMsg}
          </div>
        )}
      </div>

      {/* نتيجة التوصية الذكية */}
      {result && matchedChannel ? (
        <div className="pt-3 border-t border-purple-200/70 dark:border-purple-300/15 space-y-3 rf-enter">
          <div className="flex items-center justify-between gap-2 text-xs text-[#4B2E7A] dark:text-[#D5C9EB]">
            <span className="font-semibold text-[#7A00FF] dark:text-[#C9A8FF]">
              {t.aiMoodMatchLabel}
            </span>
            <span>{result.moodMatchTag}</span>
          </div>

          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <div className="font-display-rf text-base font-bold text-[#170A2E] dark:text-white truncate">
                {matchedChannel.displayName}
              </div>
              <div className="text-xs text-[#4B2E7A] dark:text-[#D5C9EB] truncate">
                {matchedChannel.category} ·{' '}
                <span className="font-tabular">
                  {matchedChannel.viewersCount.toLocaleString()} {t.viewers}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onWatch(matchedChannel)}
              className="min-h-[40px] px-4 py-2 rounded-xl rf-btn-primary text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <PlayIcon className="w-4 h-4" />
              <span>{t.watchNow}</span>
            </button>
          </div>

          <p className="text-xs text-[#2E1654] dark:text-[#EAE2FA] leading-relaxed">
            {result.reason}
          </p>

          {runnerUps.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#4B2E7A] dark:text-[#D5C9EB]">
              <span>{lang === 'ar' ? 'بدائل أخرى:' : 'Alternatives:'}</span>
              {runnerUps.map((alt) => (
                <button
                  key={alt.slug}
                  type="button"
                  onClick={() => onWatch(alt)}
                  className="font-semibold text-[#7A00FF] dark:text-[#C9A8FF] hover:underline"
                >
                  {alt.displayName}
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="pt-3 border-t border-purple-200/70 dark:border-purple-300/15 text-xs text-[#4B2E7A] dark:text-[#D5C9EB]">
          {streams.length > 0
            ? lang === 'ar'
              ? `جاهز للمطابقة عبر ${streams.length} قناة حية الآن.`
              : `Ready to match across ${streams.length} live Kick channels.`
            : lang === 'ar'
              ? 'بانتظار تحميل القنوات الحية...'
              : 'Waiting for live Kick channels...'}
        </div>
      )}
    </aside>
  );
};
