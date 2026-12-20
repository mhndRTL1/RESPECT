import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Link2, MessageSquarePlus, PlayCircle, Sparkles, X } from 'lucide-react';
import { Language } from '../types';

export const ONBOARDING_STORAGE_KEY = 'rf_onboarding_v1';

interface OnboardingTourModalProps {
  open: boolean;
  lang: Language;
  onClose: () => void;
}

export const OnboardingTourModal: React.FC<OnboardingTourModalProps> = ({ open, lang, onClose }) => {
  const isAr = lang === 'ar';
  const [step, setStep] = useState(0);

  const steps = isAr
    ? [
        {
          icon: PlayCircle,
          color: 'from-[#7A00FF] to-[#2EE6A6]',
          title: 'المشاهدة المباشرة',
          desc: 'افتح أي بث حي، تحكم بالجودة، وارجع بالبث من شريط الوقت عند توفر الإعادة.',
        },
        {
          icon: Link2,
          color: 'from-indigo-500 to-[#2EE6A6]',
          title: 'روابط قصيرة ومشغّل عائم',
          desc: 'ادخل لأي قناة مباشرة عبر الرابط /اسم_القناة واسحب المشغّل المصغّر بحرية.',
        },
        {
          icon: MessageSquarePlus,
          color: 'from-[#2EE6A6] to-[#7A00FF]',
          title: 'المجتمع والاقتراحات',
          desc: 'شارك في القروب والبصمات الصوتية أو أرسل بلاغاً وصوراً مباشرة من زر الاقتراح.',
        },
      ]
    : [
        {
          icon: PlayCircle,
          color: 'from-[#7A00FF] to-[#2EE6A6]',
          title: 'Live Streaming',
          desc: 'Watch live channels, pick quality, and rewind broadcasts when DVR is available.',
        },
        {
          icon: Link2,
          color: 'from-indigo-500 to-[#2EE6A6]',
          title: 'Short Links & Mini Player',
          desc: 'Open any channel directly via /channel and drag the mini-player anywhere.',
        },
        {
          icon: MessageSquarePlus,
          color: 'from-[#2EE6A6] to-[#7A00FF]',
          title: 'Community & Feedback',
          desc: 'Join group chat and voice notes, or send feedback with images anytime.',
        },
      ];

  const handleFinish = () => {
    try {
      localStorage.setItem(ONBOARDING_STORAGE_KEY, 'done');
    } catch {
      // ignore
    }
    setStep(0);
    onClose();
  };

  if (!open) return null;
  const current = steps[step];
  const Icon = current.icon;
  const isLast = step === steps.length - 1;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/82 backdrop-blur-md p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.92, y: 18 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.94, y: 10 }}
        transition={{ type: 'spring', stiffness: 320, damping: 28 }}
        dir={isAr ? 'rtl' : 'ltr'}
        className="relative w-full max-w-md rounded-3xl bg-[#141022] border border-[#C9A8FF]/30 shadow-[0_30px_90px_rgba(122,0,255,0.45)] overflow-hidden"
      >
        {/* Ambient animated aura */}
        <motion.div
          animate={{ scale: [1, 1.18, 1], opacity: [0.35, 0.55, 0.35] }}
          transition={{ duration: 4.5, repeat: Infinity, ease: 'easeInOut' }}
          className={`pointer-events-none absolute -top-20 start-1/2 -translate-x-1/2 w-72 h-72 rounded-full bg-gradient-to-br ${current.color} blur-3xl`}
        />

        <button
          type="button"
          onClick={handleFinish}
          aria-label={isAr ? 'تخطي الجولة' : 'Skip tour'}
          className="absolute top-4 end-4 z-10 w-9 h-9 rounded-xl bg-black/40 hover:bg-white/15 text-white/80 flex items-center justify-center cursor-pointer transition-colors"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="relative z-10 p-6 sm:p-7 text-center space-y-5">
          <AnimatePresence mode="wait">
            <motion.div
              key={step}
              initial={{ opacity: 0, y: 16, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.95 }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              className="space-y-4"
            >
              <motion.div
                initial={{ rotate: -8, scale: 0.85 }}
                animate={{ rotate: 0, scale: 1 }}
                transition={{ type: 'spring', stiffness: 360, damping: 18 }}
                className={`w-20 h-20 mx-auto rounded-3xl bg-gradient-to-br ${current.color} flex items-center justify-center shadow-2xl shadow-purple-950/60`}
              >
                <Icon className="w-10 h-10 text-white" />
              </motion.div>

              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-bold text-[#C9A8FF]">
                <Sparkles className="w-3 h-3" />
                <span>
                  {isAr ? `الخطوة ${step + 1} من ${steps.length}` : `Step ${step + 1} of ${steps.length}`}
                </span>
              </div>

              <h2 className="font-display-rf text-xl sm:text-2xl font-black text-white leading-snug">
                {current.title}
              </h2>
              <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed max-w-sm mx-auto">
                {current.desc}
              </p>
            </motion.div>
          </AnimatePresence>

          {/* Progress Dots */}
          <div className="flex items-center justify-center gap-1.5 pt-1">
            {steps.map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setStep(i)}
                aria-label={`Step ${i + 1}`}
                className={`h-2 rounded-full transition-all duration-300 cursor-pointer ${
                  i === step ? 'w-7 bg-[#2EE6A6]' : 'w-2 bg-white/25 hover:bg-white/45'
                }`}
              />
            ))}
          </div>

          <div className="flex items-center justify-between gap-2 pt-2">
            <button
              type="button"
              onClick={handleFinish}
              className="min-h-[42px] px-4 rounded-xl text-xs font-bold text-zinc-400 hover:text-white cursor-pointer"
            >
              {isAr ? 'تخطي' : 'Skip'}
            </button>
            <div className="flex items-center gap-2">
              {step > 0 && (
                <button
                  type="button"
                  onClick={() => setStep((s) => Math.max(0, s - 1))}
                  className="min-h-[42px] px-4 rounded-xl bg-white/10 hover:bg-white/18 text-xs font-bold text-white cursor-pointer"
                >
                  {isAr ? 'السابق' : 'Back'}
                </button>
              )}
              <button
                type="button"
                onClick={() => (isLast ? handleFinish() : setStep((s) => s + 1))}
                className="min-h-[42px] px-6 rounded-xl rf-btn-primary text-xs font-extrabold cursor-pointer shadow-lg shadow-[#7A00FF]/40"
              >
                {isLast ? (isAr ? 'ابدأ الآن!' : 'Get Started!') : isAr ? 'التالي' : 'Next'}
              </button>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
};
