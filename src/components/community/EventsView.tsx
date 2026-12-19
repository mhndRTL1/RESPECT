import React, { useCallback, useEffect, useState } from 'react';
import {
  Award,
  Brain,
  CheckCircle2,
  Coins,
  Gamepad2,
  Gift,
  HelpCircle,
  Lightbulb,
  Loader2,
  Plus,
  Send,
  Sparkles,
  ThumbsUp,
  Timer,
  TrendingUp,
  Trophy,
  Users,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useCommunity } from '../../context/CommunityContext';
import {
  CommunityGiveaway,
  DailyRiddle,
  FeatureRequest,
  FeatureRequestStatus,
  RiddleEntry,
  StreamPrediction,
} from '../../types/community';

type EventsTab = 'challenges' | 'riddles' | 'giveaways' | 'predictions' | 'suggestions';

interface TriviaQuestion {
  q: string;
  options: string[];
  answerIdx: number;
}

const RESPECT_TRIVIA_BANK: TriviaQuestion[] = [
  {
    q: 'ما هو الموقع الرسمي لبثوث صناع محتوى مجتمع RESPECT & Respect؟',
    options: ['KICK', 'Mixer', 'Vimeo', 'Dailymotion'],
    answerIdx: 0,
  },
  {
    q: 'كل كم ثانية يقوم بوت المراقبة بفحص حالة بثوث ستريمرز KICK تلقائياً؟',
    options: ['كل 20 ثانية', 'كل 10 دقائق', 'مرة يومياً', 'كل ساعة'],
    answerIdx: 0,
  },
  {
    q: 'كم مرة تتحدث لوحة متصدري القروب (Top Fans) تلقائياً؟',
    options: ['كل ساعتين', 'كل أسبوع', 'كل 30 يوماً', 'سنوياً'],
    answerIdx: 0,
  },
  {
    q: 'كيف يتم ترتيب القنوات المتصلة حالياً في صفحة البثوث؟',
    options: [
      'حسب عدد المشاهدين الأعلى فالأقل',
      'حسب الترتيب الأبجدي فقط',
      'عشوائياً في كل زيارة',
      'حسب أقدمية الحساب',
    ],
    answerIdx: 0,
  },
  {
    q: 'ماذا يحدث عندما يحصل العضو على 3 تحذيرات إشرافية متتالية؟',
    options: [
      'كتم مؤقت تلقائي لمدة 24 ساعة',
      'تغيير لون الاسم للأخضر',
      'ترقية لمشرف عام',
      'إعادة ضبط الإشعارات',
    ],
    answerIdx: 0,
  },
  {
    q: 'كيف تحصل على نقاط Respect للمشاركة في متجر التخصيص والتوقعات؟',
    options: [
      'مجاناً عبر التفاعل والحضور اليومي والتحديات',
      'عبر الشراء ببطاقة بنكية',
      'لا توجد نقاط في التطبيق',
      'عبر دعوة 100 شخص فقط',
    ],
    answerIdx: 0,
  },
];

const FEATURE_STATUS_OPTIONS: FeatureRequestStatus[] = [
  'قيد المراجعة',
  'مقبول',
  'قيد التنفيذ',
  'مكتمل',
  'غير مقبول / غير ممكن',
];

export const EventsView: React.FC = () => {
  const { firebaseUser, isVerified, isAdmin, hasPermission, userPublic, awardActivityXp } =
    useAuth();
  const {
    kickChannels,
    fetchGiveaways,
    createGiveaway,
    enterGiveaway,
    drawGiveawayWinner,
    fetchPredictions,
    createPrediction,
    placePredictionBet,
    resolvePrediction,
    fetchFeatureRequests,
    createFeatureRequest,
    upvoteFeatureRequest,
    updateFeatureRequestStatus,
    fetchDailyRiddles,
    createDailyRiddle,
    submitRiddleAnswer,
    fetchRiddleEntries,
    resolveDailyRiddle,
  } = useCommunity();

  const [activeTab, setActiveTab] = useState<EventsTab>('challenges');
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // --- #84 Respect Challenges (Trivia + Timer + Streak) ---
  const [quizActive, setQuizActive] = useState(false);
  const [quizIdx, setQuizIdx] = useState(0);
  const [quizScore, setQuizScore] = useState(0);
  const [quizStreak, setQuizStreak] = useState(0);
  const [quizTimer, setQuizTimer] = useState(15);
  const [quizDone, setQuizDone] = useState(false);
  const [selectedOpt, setSelectedOpt] = useState<number | null>(null);
  const [dailyRewardClaimed, setDailyRewardClaimed] = useState(() => {
    try {
      const today = new Date().toISOString().slice(0, 10);
      return localStorage.getItem('respect_quiz_reward_day') === today;
    } catch {
      return false;
    }
  });

  // --- #6 Daily Riddles & Challenges ---
  const [riddles, setRiddles] = useState<DailyRiddle[]>([]);
  const [showCreateRiddle, setShowCreateRiddle] = useState(false);
  const [riddleQ, setRiddleQ] = useState('');
  const [riddleHint, setRiddleHint] = useState('');
  const [riddleOfficialAns, setRiddleOfficialAns] = useState('');
  const [riddleRewardPts, setRiddleRewardPts] = useState(50);
  const [riddleAnswerDrafts, setRiddleAnswerDrafts] = useState<Record<string, string>>({});
  const [revealedHints, setRevealedHints] = useState<Record<string, boolean>>({});
  const [riddleEntriesMap, setRiddleEntriesMap] = useState<Record<string, RiddleEntry[]>>({});
  const [openEntriesRiddleId, setOpenEntriesRiddleId] = useState<string | null>(null);

  // --- #81 Giveaways ---
  const [giveaways, setGiveaways] = useState<CommunityGiveaway[]>([]);
  const [showCreateGiveaway, setShowCreateGiveaway] = useState(false);
  const [gwTitle, setGwTitle] = useState('');
  const [gwPrize, setGwPrize] = useState('');
  const [gwDesc, setGwDesc] = useState('');
  const [gwDays, setGwDays] = useState(3);
  const [busyId, setBusyId] = useState<string | null>(null);

  // --- #83 Stream Predictions ---
  const [predictions, setPredictions] = useState<StreamPrediction[]>([]);
  const [showCreatePred, setShowCreatePred] = useState(false);
  const [predTitle, setPredTitle] = useState('');
  const [predStreamer, setPredStreamer] = useState('drb7h');
  const [predOptA, setPredOptA] = useState('');
  const [predOptB, setPredOptB] = useState('');
  const [betAmount, setBetAmount] = useState(25);

  // --- #48 Suggestions ---
  const [requests, setRequests] = useState<FeatureRequest[]>([]);
  const [reqTitle, setReqTitle] = useState('');
  const [reqDesc, setReqDesc] = useState('');

  const isStaff =
    isAdmin || hasPermission('manageNewsAndStreams') || hasPermission('publishAnnouncements');

  const loadTab = useCallback(
    async (tab: EventsTab) => {
      if (tab === 'challenges') return;
      setLoading(true);
      setErrorMsg('');
      try {
        if (tab === 'riddles') {
          setRiddles(await fetchDailyRiddles());
        } else if (tab === 'giveaways') {
          setGiveaways(await fetchGiveaways());
        } else if (tab === 'predictions') {
          setPredictions(await fetchPredictions());
        } else if (tab === 'suggestions') {
          setRequests(await fetchFeatureRequests());
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'تعذر تحميل البيانات.');
      } finally {
        setLoading(false);
      }
    },
    [fetchDailyRiddles, fetchGiveaways, fetchPredictions, fetchFeatureRequests]
  );

  useEffect(() => {
    loadTab(activeTab);
  }, [activeTab, loadTab]);

  // Quiz countdown timer
  useEffect(() => {
    if (!quizActive || quizDone || selectedOpt !== null) return;
    if (quizTimer <= 0) {
      setQuizStreak(0);
      setSelectedOpt(-1);
      const t = window.setTimeout(() => {
        if (quizIdx + 1 >= RESPECT_TRIVIA_BANK.length) {
          setQuizDone(true);
        } else {
          setQuizIdx((i) => i + 1);
          setQuizTimer(15);
          setSelectedOpt(null);
        }
      }, 900);
      return () => window.clearTimeout(t);
    }
    const timer = window.setTimeout(() => setQuizTimer((s) => s - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [quizActive, quizDone, quizTimer, selectedOpt, quizIdx]);

  const startQuiz = () => {
    setQuizActive(true);
    setQuizIdx(0);
    setQuizScore(0);
    setQuizStreak(0);
    setQuizTimer(15);
    setQuizDone(false);
    setSelectedOpt(null);
    setFeedback('');
  };

  const handleAnswerQuiz = (optIdx: number) => {
    if (selectedOpt !== null || quizDone) return;
    setSelectedOpt(optIdx);
    const current = RESPECT_TRIVIA_BANK[quizIdx];
    const correct = optIdx === current.answerIdx;

    if (correct) {
      const nextStreak = quizStreak + 1;
      setQuizStreak(nextStreak);
      setQuizScore((s) => s + 100 + nextStreak * 20);
    } else {
      setQuizStreak(0);
    }

    window.setTimeout(async () => {
      if (quizIdx + 1 >= RESPECT_TRIVIA_BANK.length) {
        setQuizDone(true);
        if (isVerified && !dailyRewardClaimed) {
          try {
            await awardActivityXp(25, 20);
            const today = new Date().toISOString().slice(0, 10);
            localStorage.setItem('respect_quiz_reward_day', today);
            setDailyRewardClaimed(true);
            setFeedback('أحسنت! حصلت على مكافأة التحدي اليومي (+25 XP و +20 نقطة ريسبكت).');
          } catch {
            // Non-blocking reward claim
          }
        }
      } else {
        setQuizIdx((i) => i + 1);
        setQuizTimer(15);
        setSelectedOpt(null);
      }
    }, 950);
  };

  const handleCreateGiveaway = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyId('create_gw');
    setErrorMsg('');
    try {
      const created = await createGiveaway(gwTitle, gwPrize, gwDesc, gwDays);
      setGiveaways((prev) => [created, ...prev]);
      setGwTitle('');
      setGwPrize('');
      setGwDesc('');
      setShowCreateGiveaway(false);
      setFeedback('تم إطلاق السحب الرسمي بنجاح.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إنشاء السحب.');
    } finally {
      setBusyId(null);
    }
  };

  const handleEnterGiveaway = async (id: string) => {
    setBusyId(id);
    setErrorMsg('');
    setFeedback('');
    try {
      await enterGiveaway(id);
      setGiveaways((prev) =>
        prev.map((g) => (g.id === id ? { ...g, entriesCount: g.entriesCount + 1 } : g))
      );
      setFeedback('تم تسجيل اسمك في السحب بنجاح! حظاً موفقاً.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر المشاركة في السحب.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDrawWinner = async (id: string) => {
    setBusyId(id);
    setErrorMsg('');
    setFeedback('');
    try {
      const res = await drawGiveawayWinner(id);
      setGiveaways((prev) =>
        prev.map((g) =>
          g.id === id
            ? { ...g, status: 'drawn', winnerUid: res.winnerUid, winnerName: res.winnerName }
            : g
        )
      );
      setFeedback(`تم سحب الفائز بنجاح: ${res.winnerName}!`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر سحب الفائز.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreatePrediction = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyId('create_pred');
    setErrorMsg('');
    try {
      const created = await createPrediction(predTitle, predStreamer, predOptA, predOptB);
      setPredictions((prev) => [created, ...prev]);
      setPredTitle('');
      setPredOptA('');
      setPredOptB('');
      setShowCreatePred(false);
      setFeedback('تم إنشاء توقع البث بنجاح.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إنشاء التوقع.');
    } finally {
      setBusyId(null);
    }
  };

  const handlePlaceBet = async (predictionId: string, option: 'A' | 'B') => {
    setBusyId(`${predictionId}_${option}`);
    setErrorMsg('');
    setFeedback('');
    try {
      await placePredictionBet(predictionId, option, betAmount);
      setPredictions(await fetchPredictions());
      setFeedback(`تم تسجيل توقعك بـ ${betAmount} نقطة Respect مجانية!`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تسجيل التوقع.');
    } finally {
      setBusyId(null);
    }
  };

  const handleResolvePrediction = async (predictionId: string, winner: 'A' | 'B') => {
    setBusyId(predictionId);
    setErrorMsg('');
    try {
      await resolvePrediction(predictionId, winner);
      setPredictions(await fetchPredictions());
      setFeedback('تم حسم نتيجة التوقع.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر حسم التوقع.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateRiddle = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyId('create_riddle');
    setErrorMsg('');
    setFeedback('');
    try {
      const created = await createDailyRiddle(
        riddleQ,
        riddleHint,
        riddleOfficialAns,
        riddleRewardPts
      );
      setRiddles((prev) => [created, ...prev]);
      setRiddleQ('');
      setRiddleHint('');
      setRiddleOfficialAns('');
      setShowCreateRiddle(false);
      setFeedback('تم نشر اللغز اليومي بنجاح!');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر نشر اللغز.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSubmitRiddleAnswer = async (riddleId: string) => {
    const ans = (riddleAnswerDrafts[riddleId] || '').trim();
    if (!ans) return;
    setBusyId(`riddle_ans_${riddleId}`);
    setErrorMsg('');
    setFeedback('');
    try {
      await submitRiddleAnswer(riddleId, ans);
      setRiddles((prev) =>
        prev.map((r) => (r.id === riddleId ? { ...r, entriesCount: r.entriesCount + 1 } : r))
      );
      setRiddleAnswerDrafts((prev) => ({ ...prev, [riddleId]: '' }));
      setFeedback('تم تسجيل إجابتك! حصلت على +10 XP و +5 نقاط لمشاركتك.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إرسال الإجابة.');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleRiddleEntries = async (riddleId: string) => {
    if (openEntriesRiddleId === riddleId) {
      setOpenEntriesRiddleId(null);
      return;
    }
    setOpenEntriesRiddleId(riddleId);
    if (!riddleEntriesMap[riddleId]) {
      try {
        const list = await fetchRiddleEntries(riddleId);
        setRiddleEntriesMap((prev) => ({ ...prev, [riddleId]: list }));
      } catch {
        // Ignore transient read issue
      }
    }
  };

  const handleResolveRiddle = async (
    riddle: DailyRiddle,
    winnerUid: string,
    winnerName: string,
    finalAnswer?: string
  ) => {
    setBusyId(`resolve_${riddle.id}`);
    setErrorMsg('');
    setFeedback('');
    try {
      const answerToSave = finalAnswer || riddle.officialAnswer || 'تم الحل';
      await resolveDailyRiddle(riddle.id, winnerUid, winnerName, answerToSave);
      setRiddles((prev) =>
        prev.map((r) =>
          r.id === riddle.id
            ? {
                ...r,
                status: 'solved',
                winnerUid,
                winnerName,
                officialAnswer: answerToSave,
              }
            : r
        )
      );
      setFeedback(
        winnerName ? `تم اعتماد ${winnerName} فائزاً باللغز ومنحه المكافأة!` : 'تم إغلاق اللغز وكشف الحل.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر حسم اللغز.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSubmitSuggestion = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyId('create_req');
    setErrorMsg('');
    try {
      const created = await createFeatureRequest(reqTitle, reqDesc);
      setRequests((prev) => [created, ...prev]);
      setReqTitle('');
      setReqDesc('');
      setFeedback('تم إرسال اقتراحك لمراجعة الإدارة والتصويت.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إرسال الاقتراح.');
    } finally {
      setBusyId(null);
    }
  };

  const currentQuestion = RESPECT_TRIVIA_BANK[quizIdx];

  return (
    <section className="max-w-4xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#F5F4F9] flex items-center gap-2">
            <Trophy className="w-5 h-5 text-[#9730FF]" />
            <span>الفعاليات والتحديات — RESPECT LIVE</span>
          </h1>
          <p className="text-xs sm:text-sm text-zinc-400 mt-0.5">
            تحديات Respect، السحوبات الرسمية، توقعات البثوث بنقاط مجانية، وصندوق اقتراحات الأعضاء.
          </p>
        </div>

        {isVerified && (
          <div className="px-3.5 py-2 rounded-xl bg-[#19181F] border border-amber-500/30 text-xs font-mono-num text-amber-300 inline-flex items-center gap-1.5">
            <Coins className="w-4 h-4" />
            <span>نقاطك المجانية: {userPublic?.respectPoints ?? 0}</span>
          </div>
        )}
      </div>

      {/* Sub-navigation */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 rounded-2xl bg-[#121118] border border-white/10 p-1.5">
        {(
          [
            { id: 'challenges', label: 'تحديات Respect', icon: <Gamepad2 className="w-3.5 h-3.5" /> },
            { id: 'riddles', label: 'الألغاز اليومية', icon: <Brain className="w-3.5 h-3.5" /> },
            { id: 'giveaways', label: 'السحوبات الرسمية', icon: <Gift className="w-3.5 h-3.5" /> },
            { id: 'predictions', label: 'توقعات البثوث', icon: <TrendingUp className="w-3.5 h-3.5" /> },
            { id: 'suggestions', label: 'الاقتراحات', icon: <Lightbulb className="w-3.5 h-3.5" /> },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`min-h-[42px] px-2.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all duration-150 active:scale-95 cursor-pointer ${
              activeTab === tab.id
                ? 'bg-[#9730FF] text-white shadow-sm'
                : 'text-zinc-400 hover:text-white hover:bg-white/5'
            }`}
          >
            {tab.icon}
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {feedback && (
        <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3.5 text-xs text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-3.5 text-xs text-red-300">
          {errorMsg}
        </div>
      )}

      {/* TAB 1: RESPECT CHALLENGES (#84) */}
      {activeTab === 'challenges' && (
        <div className="rounded-2xl bg-[#19181F] border border-white/10 p-5 sm:p-6 space-y-5">
          {!quizActive ? (
            <div className="text-center space-y-4 py-4">
              <div className="w-14 h-14 rounded-2xl bg-[#9730FF]/15 border border-[#9730FF]/40 text-[#C084FC] flex items-center justify-center mx-auto">
                <Sparkles className="w-7 h-7" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-lg font-bold text-[#F5F4F9]">تحدي معرفة Respect & KICK اليومي</h2>
                <p className="text-xs sm:text-sm text-zinc-400 max-w-md mx-auto">
                  أجب على 6 أسئلة سريعة مع مضاعف السلسلة (Streak) واربح +25 XP و +20 نقطة ريسبكت مجانية مرة كل يوم.
                </p>
              </div>
              <button
                type="button"
                onClick={startQuiz}
                className="min-h-[44px] px-7 rounded-xl bg-[#9730FF] hover:bg-[#8220E8] text-sm font-bold text-white cursor-pointer"
              >
                {dailyRewardClaimed ? 'لعب مجدداً للتدريب' : 'ابدأ التحدي الآن'}
              </button>
            </div>
          ) : quizDone ? (
            <div className="text-center space-y-4 py-4">
              <Award className="w-12 h-12 text-amber-300 mx-auto" />
              <h2 className="text-xl font-extrabold text-[#F5F4F9]">انتهت الجولة!</h2>
              <p className="text-sm text-zinc-300 font-mono-num">
                نتيجتك النهائية: <strong className="text-[#C084FC]">{quizScore} نقطة</strong>
              </p>
              <button
                type="button"
                onClick={startQuiz}
                className="min-h-[42px] px-6 rounded-xl bg-[#9730FF] hover:bg-[#8220E8] text-xs font-bold text-white cursor-pointer"
              >
                جولة جديدة
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-mono-num text-zinc-400">
                  السؤال {quizIdx + 1} من {RESPECT_TRIVIA_BANK.length}
                </span>
                <div className="flex items-center gap-3 font-mono-num">
                  <span className="text-amber-300">النقاط: {quizScore}</span>
                  <span className="text-[#C084FC]">السلسلة: x{quizStreak + 1}</span>
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border ${
                      quizTimer <= 5
                        ? 'bg-red-500/15 border-red-500/40 text-red-300'
                        : 'bg-[#08080B] border-white/15 text-zinc-200'
                    }`}
                  >
                    <Timer className="w-3.5 h-3.5" />
                    {quizTimer}ث
                  </span>
                </div>
              </div>

              <h3 className="text-base sm:text-lg font-bold text-[#F5F4F9]">{currentQuestion.q}</h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {currentQuestion.options.map((opt, idx) => {
                  const answered = selectedOpt !== null;
                  const isCorrect = idx === currentQuestion.answerIdx;
                  const isSelected = idx === selectedOpt;
                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={answered}
                      onClick={() => handleAnswerQuiz(idx)}
                      className={`min-h-[48px] px-4 py-3 rounded-xl border text-right text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                        !answered
                          ? 'bg-[#08080B] hover:border-[#9730FF]/60 border-white/10 text-zinc-200'
                          : isCorrect
                          ? 'bg-emerald-500/20 border-emerald-500 text-emerald-200'
                          : isSelected
                          ? 'bg-red-500/20 border-red-500 text-red-200'
                          : 'bg-[#08080B] border-white/10 text-zinc-500'
                      }`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 1.5: DAILY RIDDLES & CHALLENGES (#6) */}
      {activeTab === 'riddles' && (
        <div className="space-y-4">
          <div className="rounded-xl bg-[#121118] border border-white/10 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-300">
            <span className="inline-flex items-center gap-1.5">
              <Brain className="w-4 h-4 text-[#9730FF]" />
              <span>ألغاز يومية يطرحها المشرفون — أول إجابة صحيحة معتمدة تحصل على الجائزة ووسام العبقري.</span>
            </span>
            {isStaff && (
              <button
                type="button"
                onClick={() => setShowCreateRiddle((v) => !v)}
                className="min-h-[36px] px-3.5 rounded-xl bg-[#9730FF] hover:bg-[#8220E8] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>طرح لغز جديد</span>
              </button>
            )}
          </div>

          {showCreateRiddle && isStaff && (
            <form
              onSubmit={handleCreateRiddle}
              className="rounded-2xl bg-[#121118] border border-[#9730FF]/40 p-5 space-y-3"
            >
              <input
                type="text"
                required
                minLength={6}
                maxLength={240}
                value={riddleQ}
                onChange={(e) => setRiddleQ(e.target.value)}
                placeholder="نص اللغز أو التحدي..."
                className="w-full min-h-[44px] rounded-xl bg-[#08080B] border border-white/10 px-3.5 text-xs sm:text-sm text-white"
              />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  maxLength={160}
                  value={riddleHint}
                  onChange={(e) => setRiddleHint(e.target.value)}
                  placeholder="تلميح مساعد (اختياري)..."
                  className="min-h-[42px] rounded-xl bg-[#08080B] border border-white/10 px-3 text-xs text-white"
                />
                <input
                  type="text"
                  maxLength={160}
                  value={riddleOfficialAns}
                  onChange={(e) => setRiddleOfficialAns(e.target.value)}
                  placeholder="الحل المعتمد (يظهر بعد الإغلاق)..."
                  className="min-h-[42px] rounded-xl bg-[#08080B] border border-white/10 px-3 text-xs text-white"
                />
                <label className="flex items-center justify-between gap-2 rounded-xl bg-[#08080B] border border-white/10 px-3 text-xs text-zinc-300">
                  <span>المكافأة (XP + نقطة):</span>
                  <input
                    type="number"
                    min={10}
                    max={500}
                    value={riddleRewardPts}
                    onChange={(e) => setRiddleRewardPts(Math.max(10, Math.min(500, Number(e.target.value) || 50)))}
                    className="w-16 bg-transparent text-left font-mono-num text-amber-300 font-bold focus:outline-none"
                  />
                </label>
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={busyId === 'create_riddle'}
                  className="min-h-[40px] px-5 rounded-xl bg-[#9730FF] hover:bg-[#8220E8] text-xs font-bold text-white cursor-pointer"
                >
                  {busyId === 'create_riddle' ? 'جاري النشر...' : 'نشر اللغز الآن'}
                </button>
              </div>
            </form>
          )}

          {loading ? (
            <div className="flex justify-center py-10">
              <Loader2 className="w-6 h-6 animate-spin text-[#9730FF]" />
            </div>
          ) : riddles.length === 0 ? (
            <div className="rounded-2xl bg-[#121118] border border-white/10 p-8 text-center text-xs text-zinc-400">
              لا توجد ألغاز منشورة حالياً. ترقب لغز اليوم القادم من الإدارة والمشرفين!
            </div>
          ) : (
            <div className="space-y-3">
              {riddles.map((r) => {
                const isSolved = r.status === 'solved';
                const showHint = Boolean(revealedHints[r.id]);
                const entries = riddleEntriesMap[r.id] || [];
                const entriesOpen = openEntriesRiddleId === r.id;

                return (
                  <div
                    key={r.id}
                    className="rounded-2xl bg-[#121118] border border-white/10 p-4 sm:p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="px-2.5 py-0.5 rounded-lg bg-amber-500/15 border border-amber-500/35 text-[11px] font-bold font-mono-num text-amber-300">
                        الجائزة: +{r.rewardPoints} نقطة & +{r.rewardXp} XP
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold ${
                          isSolved
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-[#9730FF]/20 text-[#C084FC]'
                        }`}
                      >
                        {isSolved ? 'تم الحل' : 'مفتوح للمشاركة'}
                      </span>
                    </div>

                    <h3 className="text-sm sm:text-base font-bold text-[#F5F4F9] leading-relaxed">
                      {r.question}
                    </h3>

                    {r.hint && (
                      <div>
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedHints((prev) => ({ ...prev, [r.id]: !prev[r.id] }))
                          }
                          className="text-[11px] font-semibold text-[#50A6FF] hover:underline inline-flex items-center gap-1 cursor-pointer"
                        >
                          <HelpCircle className="w-3.5 h-3.5" />
                          <span>{showHint ? 'إخفاء التلميح' : 'عرض تلميح مساعد'}</span>
                        </button>
                        {showHint && (
                          <div className="mt-1.5 rounded-xl bg-[#08080B] border border-[#50A6FF]/25 px-3 py-2 text-xs text-zinc-300">
                            {r.hint}
                          </div>
                        )}
                      </div>
                    )}

                    {isSolved ? (
                      <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/35 p-3 text-xs space-y-1">
                        {r.winnerName && (
                          <div className="font-bold text-emerald-300">
                            🏆 الفائز: {r.winnerName}
                          </div>
                        )}
                        {r.officialAnswer && (
                          <div className="text-zinc-200">
                            الحل الصحيح: <strong className="text-white">{r.officialAnswer}</strong>
                          </div>
                        )}
                      </div>
                    ) : isVerified ? (
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          maxLength={200}
                          value={riddleAnswerDrafts[r.id] || ''}
                          onChange={(e) =>
                            setRiddleAnswerDrafts((prev) => ({ ...prev, [r.id]: e.target.value }))
                          }
                          placeholder="اكتب إجابتك هنا..."
                          className="flex-1 min-h-[42px] rounded-xl bg-[#08080B] border border-white/10 focus:border-[#9730FF] focus:outline-none px-3.5 text-xs text-white"
                        />
                        <button
                          type="button"
                          disabled={busyId === `riddle_ans_${r.id}` || !(riddleAnswerDrafts[r.id] || '').trim()}
                          onClick={() => handleSubmitRiddleAnswer(r.id)}
                          className="min-h-[42px] px-4 rounded-xl bg-[#9730FF] hover:bg-[#8220E8] disabled:opacity-40 text-xs font-bold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>إرسال الإجابة</span>
                        </button>
                      </div>
                    ) : (
                      <p className="text-[11px] text-zinc-400">سجّل الدخول لتتمكن من إرسال إجابتك.</p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10 text-[11px] text-zinc-400">
                      <span className="font-mono-num inline-flex items-center gap-1">
                        <Users className="w-3.5 h-3.5 text-[#9730FF]" />
                        المشاركات: {r.entriesCount}
                      </span>

                      {isStaff && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleToggleRiddleEntries(r.id)}
                            className="px-3 py-1 rounded-lg bg-[#08080B] border border-white/10 text-zinc-200 hover:border-white/25 cursor-pointer"
                          >
                            {entriesOpen ? 'إخفاء الإجابات' : `مراجعة الإجابات (${r.entriesCount})`}
                          </button>
                          {!isSolved && (
                            <button
                              type="button"
                              disabled={busyId === `resolve_${r.id}`}
                              onClick={() => handleResolveRiddle(r, '', '', r.officialAnswer || 'تم إغلاق اللغز')}
                              className="px-3 py-1 rounded-lg bg-white/5 text-zinc-300 hover:bg-white/10 cursor-pointer"
                            >
                              إغلاق وكشف الحل
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {isStaff && entriesOpen && (
                      <div className="rounded-xl bg-[#08080B] border border-white/10 p-3 space-y-2 max-h-60 overflow-y-auto">
                        {entries.length === 0 ? (
                          <p className="text-xs text-zinc-500 text-center py-2">لا توجد إجابات بعد.</p>
                        ) : (
                          entries.map((ent) => (
                            <div
                              key={ent.uid}
                              className="flex items-center justify-between gap-2 rounded-lg bg-[#121118] border border-white/5 p-2.5 text-xs"
                            >
                              <div className="min-w-0">
                                <span className="font-bold text-white">{ent.displayName}: </span>
                                <span className="text-zinc-300">{ent.answer}</span>
                              </div>
                              {!isSolved && (
                                <button
                                  type="button"
                                  disabled={busyId === `resolve_${r.id}`}
                                  onClick={() => handleResolveRiddle(r, ent.uid, ent.displayName, ent.answer)}
                                  className="px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-bold shrink-0 cursor-pointer"
                                >
                                  اعتماد فائز
                                </button>
                              )}
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: GIVEAWAYS (#81) */}
      {activeTab === 'giveaways' && (
        <div className="space-y-4">
          {isStaff && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowCreateGiveaway((v) => !v)}
                className="min-h-[40px] px-4 rounded-xl bg-[#9730FF] hover:bg-[#8220E8] text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>إطلاق سحب رسمي جديد</span>
              </button>
            </div>
          )}

          {showCreateGiveaway && isStaff && (
            <form
              onSubmit={handleCreateGiveaway}
              className="rounded-2xl bg-[#19181F] border border-[#9730FF]/45 p-5 space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={gwTitle}
                  onChange={(e) => setGwTitle(e.target.value)}
                  placeholder="عنوان السحب..."
                  className="min-h-[42px] rounded-xl bg-[#08080B] border border-white/10 px-3 text-xs sm:text-sm text-white"
                />
                <input
                  type="text"
                  required
                  value={gwPrize}
                  onChange={(e) => setGwPrize(e.target.value)}
                  placeholder="الجائزة (مثال: اشتراك KICK / وسام خاص)..."
                  className="min-h-[42px] rounded-xl bg-[#08080B] border border-white/10 px-3 text-xs sm:text-sm text-white"
                />
              </div>
              <textarea
                rows={2}
                value={gwDesc}
                onChange={(e) => setGwDesc(e.target.value)}
                placeholder="تفاصيل وشروط السحب..."
                className="w-full rounded-xl bg-[#08080B] border border-white/10 p-3 text-xs sm:text-sm text-white"
              />
              <div className="flex items-center justify-between gap-3">
                <label className="text-xs text-zinc-300 flex items-center gap-2">
                  <span>المدة (أيام):</span>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={gwDays}
                    onChange={(e) => setGwDays(Math.max(1, Number(e.target.value) || 1))}
                    className="w-20 min-h-[36px] rounded-lg bg-[#08080B] border border-white/10 px-2 text-center font-mono-num"
                  />
                </label>
                <button
                  type="submit"
                  disabled={busyId === 'create_gw'}
                  className="min-h-[40px] px-5 rounded-xl bg-[#9730FF] text-xs font-bold text-white cursor-pointer"
                >
                  نشر السحب
                </button>
              </div>
            </form>
          )}

          {loading ? (
            <div className="flex justify-center py-10">
              <Loader2 className="w-6 h-6 animate-spin text-[#9730FF]" />
            </div>
          ) : giveaways.length === 0 ? (
            <div className="rounded-2xl bg-[#19181F] border border-white/10 p-8 text-center text-xs text-zinc-400">
              لا توجد سحوبات نشطة حالياً. ترقب السحوبات القادمة من الإدارة!
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {giveaways.map((gw) => (
                <div
                  key={gw.id}
                  className="rounded-2xl bg-[#19181F] border border-white/10 p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[11px] font-bold text-[#C084FC] inline-flex items-center gap-1">
                        <Gift className="w-3.5 h-3.5" />
                        {gw.prize}
                      </span>
                      <h3 className="text-sm sm:text-base font-bold text-[#F5F4F9] mt-0.5">{gw.title}</h3>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                        gw.status === 'open'
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-white/5 text-zinc-400'
                      }`}
                    >
                      {gw.status === 'open' ? 'مفتوح' : gw.status === 'drawn' ? 'تم السحب' : 'مغلق'}
                    </span>
                  </div>

                  {gw.description && <p className="text-xs text-zinc-400">{gw.description}</p>}

                  {gw.status === 'drawn' && gw.winnerName && (
                    <div className="rounded-xl bg-amber-500/10 border border-amber-500/35 px-3 py-2 text-xs text-amber-200 font-semibold">
                      🏆 الفائز: {gw.winnerName}
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10">
                    <span className="text-[11px] text-zinc-400 font-mono-num">
                      المشاركون: {gw.entriesCount}
                    </span>
                    <div className="flex items-center gap-2">
                      {gw.status === 'open' && isVerified && (
                        <button
                          type="button"
                          disabled={busyId === gw.id}
                          onClick={() => handleEnterGiveaway(gw.id)}
                          className="min-h-[36px] px-3.5 rounded-xl bg-[#9730FF] hover:bg-[#8220E8] text-xs font-semibold text-white cursor-pointer"
                        >
                          {busyId === gw.id ? '...' : 'دخول السحب'}
                        </button>
                      )}
                      {gw.status === 'open' && isStaff && (
                        <button
                          type="button"
                          disabled={busyId === gw.id}
                          onClick={() => handleDrawWinner(gw.id)}
                          className="min-h-[36px] px-3 rounded-xl bg-[#08080B] border border-amber-500/40 text-xs font-semibold text-amber-300 cursor-pointer"
                        >
                          سحب الفائز
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: STREAM PREDICTIONS (#83 - Staff Created, Free Earned Points) */}
      {activeTab === 'predictions' && (
        <div className="space-y-4">
          <div className="rounded-xl bg-[#19181F] border border-white/10 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-300">
            <span>توقعات البثوث مجانية 100% باستخدام نقاط Respect التي تجمعها من التفاعل.</span>
            {isStaff && (
              <button
                type="button"
                onClick={() => setShowCreatePred((v) => !v)}
                className="min-h-[34px] px-3 rounded-lg bg-[#9730FF] text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>توقع جديد (للمشرفين)</span>
              </button>
            )}
          </div>

          {showCreatePred && isStaff && (
            <form
              onSubmit={handleCreatePrediction}
              className="rounded-2xl bg-[#19181F] border border-[#9730FF]/45 p-5 space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={predTitle}
                  onChange={(e) => setPredTitle(e.target.value)}
                  placeholder="سؤال التوقع (مثال: هل سيفوز دربحة بالمهمة؟)"
                  className="min-h-[42px] rounded-xl bg-[#08080B] border border-white/10 px-3 text-xs sm:text-sm text-white"
                />
                <select
                  value={predStreamer}
                  onChange={(e) => setPredStreamer(e.target.value)}
                  className="min-h-[42px] rounded-xl bg-[#08080B] border border-white/10 px-3 text-xs sm:text-sm text-white"
                >
                  {kickChannels.length === 0 ? (
                    <option value="drb7h">drb7h</option>
                  ) : (
                    kickChannels.slice(0, 60).map((c) => (
                      <option key={c.slug} value={c.slug}>
                        {c.displayName} ({c.slug})
                      </option>
                    ))
                  )}
                </select>
                <input
                  type="text"
                  required
                  value={predOptA}
                  onChange={(e) => setPredOptA(e.target.value)}
                  placeholder="الخيار الأول (أ)..."
                  className="min-h-[42px] rounded-xl bg-[#08080B] border border-white/10 px-3 text-xs sm:text-sm text-white"
                />
                <input
                  type="text"
                  required
                  value={predOptB}
                  onChange={(e) => setPredOptB(e.target.value)}
                  placeholder="الخيار الثاني (ب)..."
                  className="min-h-[42px] rounded-xl bg-[#08080B] border border-white/10 px-3 text-xs sm:text-sm text-white"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={busyId === 'create_pred'}
                  className="min-h-[40px] px-5 rounded-xl bg-[#9730FF] text-xs font-bold text-white cursor-pointer"
                >
                  إطلاق التوقع
                </button>
              </div>
            </form>
          )}

          {isVerified && (
            <div className="flex items-center gap-2 text-xs text-zinc-400">
              <span>قيمة المشاركة بالنقاط المجانية:</span>
              {[10, 25, 50, 100].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setBetAmount(amt)}
                  className={`px-3 py-1 rounded-full font-mono-num font-semibold cursor-pointer ${
                    betAmount === amt
                      ? 'bg-[#9730FF] text-white'
                      : 'bg-[#19181F] border border-white/10 text-zinc-300'
                  }`}
                >
                  {amt}
                </button>
              ))}
            </div>
          )}

          {loading ? (
            <div className="flex justify-center py-10">
              <Loader2 className="w-6 h-6 animate-spin text-[#9730FF]" />
            </div>
          ) : predictions.length === 0 ? (
            <div className="rounded-2xl bg-[#19181F] border border-white/10 p-8 text-center text-xs text-zinc-400">
              لا توجد توقعات بثوث مفتوحة حالياً — يتم إنشاؤها من قِبل المشرفين أثناء البثوث.
            </div>
          ) : (
            <div className="space-y-3">
              {predictions.map((pred) => (
                <div
                  key={pred.id}
                  className="rounded-2xl bg-[#19181F] border border-white/10 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-[11px] font-mono-num text-emerald-400">
                        KICK / {pred.streamerSlug}
                      </span>
                      <h3 className="text-sm sm:text-base font-bold text-[#F5F4F9]">{pred.title}</h3>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                        pred.status === 'open'
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-white/5 text-zinc-400'
                      }`}
                    >
                      {pred.status === 'open'
                        ? 'مفتوح للتوقع'
                        : pred.status === 'resolved'
                        ? `الفائز: ${pred.winningOption === 'A' ? pred.optionA : pred.optionB}`
                        : 'مغلق'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={pred.status !== 'open' || !isVerified || busyId !== null}
                      onClick={() => handlePlaceBet(pred.id, 'A')}
                      className={`rounded-xl border p-3 text-right space-y-1 transition-colors cursor-pointer ${
                        pred.winningOption === 'A'
                          ? 'bg-emerald-500/20 border-emerald-500'
                          : 'bg-[#08080B] border-white/10 hover:border-[#9730FF]/60'
                      }`}
                    >
                      <div className="text-xs font-bold text-[#F5F4F9]">{pred.optionA}</div>
                      <div className="text-[11px] text-zinc-400 font-mono-num">
                        {pred.poolA} نقطة · {pred.countA} مشارك
                      </div>
                    </button>

                    <button
                      type="button"
                      disabled={pred.status !== 'open' || !isVerified || busyId !== null}
                      onClick={() => handlePlaceBet(pred.id, 'B')}
                      className={`rounded-xl border p-3 text-right space-y-1 transition-colors cursor-pointer ${
                        pred.winningOption === 'B'
                          ? 'bg-emerald-500/20 border-emerald-500'
                          : 'bg-[#08080B] border-white/10 hover:border-[#50A6FF]/60'
                      }`}
                    >
                      <div className="text-xs font-bold text-[#F5F4F9]">{pred.optionB}</div>
                      <div className="text-[11px] text-zinc-400 font-mono-num">
                        {pred.poolB} نقطة · {pred.countB} مشارك
                      </div>
                    </button>
                  </div>

                  {isStaff && pred.status === 'open' && (
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/10 text-[11px]">
                      <span className="text-zinc-400">حسم المشرف:</span>
                      <button
                        type="button"
                        onClick={() => handleResolvePrediction(pred.id, 'A')}
                        className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 cursor-pointer"
                      >
                        فوز: {pred.optionA}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleResolvePrediction(pred.id, 'B')}
                        className="px-2.5 py-1 rounded-lg bg-[#50A6FF]/15 text-[#50A6FF] cursor-pointer"
                      >
                        فوز: {pred.optionB}
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: SUGGESTIONS BOX (#48) */}
      {activeTab === 'suggestions' && (
        <div className="space-y-4">
          {isVerified && (
            <form
              onSubmit={handleSubmitSuggestion}
              className="rounded-2xl bg-[#19181F] border border-white/10 p-5 space-y-3"
            >
              <h2 className="text-sm font-bold text-[#F5F4F9]">اقترح ميزة أو تحسيناً للمجتمع</h2>
              <input
                type="text"
                required
                minLength={3}
                maxLength={120}
                value={reqTitle}
                onChange={(e) => setReqTitle(e.target.value)}
                placeholder="عنوان الاقتراح..."
                className="w-full min-h-[42px] rounded-xl bg-[#08080B] border border-white/10 px-3.5 text-xs sm:text-sm text-white"
              />
              <textarea
                rows={2}
                maxLength={500}
                value={reqDesc}
                onChange={(e) => setReqDesc(e.target.value)}
                placeholder="تفاصيل الفكرة (اختياري)..."
                className="w-full rounded-xl bg-[#08080B] border border-white/10 p-3 text-xs sm:text-sm text-white"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={busyId === 'create_req'}
                  className="min-h-[40px] px-5 rounded-xl bg-[#9730FF] hover:bg-[#8220E8] text-xs font-bold text-white cursor-pointer"
                >
                  {busyId === 'create_req' ? 'جاري الإرسال...' : 'إرسال الاقتراح'}
                </button>
              </div>
            </form>
          )}

          {loading ? (
            <div className="flex justify-center py-10">
              <Loader2 className="w-6 h-6 animate-spin text-[#9730FF]" />
            </div>
          ) : requests.length === 0 ? (
            <div className="rounded-2xl bg-[#19181F] border border-white/10 p-8 text-center text-xs text-zinc-400">
              لا توجد اقتراحات بعد — كن أول من يشارك فكرة لتطوير ريسبكت!
            </div>
          ) : (
            <div className="space-y-2.5">
              {requests.map((req) => {
                const statusColor =
                  req.status === 'مكتمل'
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                    : req.status === 'غير مقبول / غير ممكن'
                    ? 'bg-red-500/15 text-red-300 border-red-500/35'
                    : 'bg-[#9730FF]/15 text-[#C084FC] border-[#9730FF]/35';

                return (
                  <div
                    key={req.id}
                    className="rounded-2xl bg-[#19181F] border border-white/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`px-2.5 py-0.5 rounded-full border text-[10px] font-bold ${statusColor}`}>
                          {req.status}
                        </span>
                        <span className="text-[11px] text-zinc-400">بواسطة {req.authorName}</span>
                      </div>
                      <h3 className="text-sm font-bold text-[#F5F4F9]">{req.title}</h3>
                      {req.description && <p className="text-xs text-zinc-400">{req.description}</p>}
                      {req.adminNote && (
                        <p className="text-[11px] text-[#50A6FF]">ملاحظة الإدارة: {req.adminNote}</p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {isStaff && (
                        <select
                          value={req.status}
                          onChange={async (e) => {
                            const nextStatus = e.target.value as FeatureRequestStatus;
                            try {
                              await updateFeatureRequestStatus(req.id, nextStatus, req.adminNote || '');
                              setRequests((prev) =>
                                prev.map((r) => (r.id === req.id ? { ...r, status: nextStatus } : r))
                              );
                            } catch (err) {
                              setErrorMsg(err instanceof Error ? err.message : 'تعذر تحديث الحالة.');
                            }
                          }}
                          className="min-h-[34px] rounded-lg bg-[#08080B] border border-white/10 px-2 text-[11px] text-white"
                        >
                          {FEATURE_STATUS_OPTIONS.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      )}

                      <button
                        type="button"
                        disabled={!isVerified}
                        onClick={async () => {
                          if (!firebaseUser) return;
                          try {
                            setErrorMsg('');
                            await upvoteFeatureRequest(req.id);
                            setRequests(await fetchFeatureRequests());
                          } catch (err) {
                            setErrorMsg(
                              err instanceof Error ? err.message : 'تعذر تسجيل صوتك للاقتراح.'
                            );
                          }
                        }}
                        className="min-h-[36px] px-3 rounded-xl bg-[#08080B] hover:bg-white/5 border border-white/10 text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <ThumbsUp className="w-3.5 h-3.5 text-[#9730FF]" />
                        <span className="font-mono-num">{req.upvotesCount}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
