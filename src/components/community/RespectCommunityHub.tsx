import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  BarChart3,
  ChevronDown,
  Flame,
  HelpCircle,
  MessageCircle,
  MessagesSquare,
  MoreHorizontal,
  Newspaper,
  Send,
  Sparkles,
  Trophy,
  UserCircle2,
  X,
} from 'lucide-react';
import { KickStreamItem, Language } from '../../types';
import { AuthProvider, useAuth } from '../../context/AuthContext';
import { ProfileSetupModal } from '../ProfileSetupModal';
import { CommunityProvider, useCommunity } from '../../context/CommunityContext';
import { RespectLogo } from './RespectLogo';
import { GroupChatView } from './GroupChatView';
import { FeedSection } from './FeedSection';
import { PollsSection } from './PollsSection';
import { QASection } from './QASection';
import { TopFansSection } from './TopFansSection';
import { ThreadsAnalyticsView } from './ThreadsAnalyticsView';
import { EventsView } from './EventsView';
import { AccountView } from './AccountView';
import { DirectMessagesModal } from './DirectMessagesModal';
import { MemberProfileModal } from './MemberProfileModal';

export type CommunityTab =
  | 'chat'
  | 'feed'
  | 'polls'
  | 'qa'
  | 'topfans'
  | 'threads'
  | 'events'
  | 'account';

interface RespectCommunityHubProps {
  streams: KickStreamItem[];
  lang: Language;
  isAdmin: boolean;
  initialTab?: CommunityTab;
  onOpenAuth: () => void;
  onWatchStream: (slug: string) => void;
  onOpenAdmin?: () => void;
}

const CommunityHubInner: React.FC<{
  lang: Language;
  initialTab: CommunityTab;
  onOpenAuth: () => void;
  onWatchStream: (slug: string) => void;
  onOpenAdmin?: () => void;
}> = ({ lang, initialTab, onOpenAuth, onWatchStream, onOpenAdmin }) => {
  const isAr = lang === 'ar';
  const { firebaseUser, userPublic, isVerified } = useAuth();
  const { liveToast, dismissToast } = useCommunity();

  const [activeTab, setActiveTab] = useState<CommunityTab>(initialTab);
  const [moreOpen, setMoreOpen] = useState(false);
  const [selectedMemberUid, setSelectedMemberUid] = useState<string | null>(null);
  const [dmOpen, setDmOpen] = useState(false);
  const [dmTargetUid, setDmTargetUid] = useState<string | null>(null);
  const [legalTab, setLegalTab] = useState<'rules' | 'privacy' | 'terms' | null>(null);
  const moreRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!moreOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [moreOpen]);

  const primaryTabs = useMemo<
    { id: CommunityTab; label: string; shortLabel: string; icon: React.ReactNode }[]
  >(
    () => [
      {
        id: 'chat',
        label: isAr ? 'الدردشة' : 'Chat',
        shortLabel: isAr ? 'الدردشة' : 'Chat',
        icon: <MessagesSquare className="w-4 h-4 shrink-0" />,
      },
      {
        id: 'feed',
        label: isAr ? 'المنشورات' : 'Feed',
        shortLabel: isAr ? 'المنشورات' : 'Feed',
        icon: <Newspaper className="w-4 h-4 shrink-0" />,
      },
      {
        id: 'polls',
        label: isAr ? 'التصويتات' : 'Polls',
        shortLabel: isAr ? 'تصويت' : 'Polls',
        icon: <BarChart3 className="w-4 h-4 shrink-0" />,
      },
      {
        id: 'events',
        label: isAr ? 'الفعاليات' : 'Events',
        shortLabel: isAr ? 'فعاليات' : 'Events',
        icon: <Sparkles className="w-4 h-4 shrink-0" />,
      },
    ],
    [isAr]
  );

  const moreTabs = useMemo<
    { id: CommunityTab; label: string; icon: React.ReactNode }[]
  >(
    () => [
      {
        id: 'qa',
        label: isAr ? 'سؤال وجواب' : 'Q&A',
        icon: <HelpCircle className="w-4 h-4 shrink-0" />,
      },
      {
        id: 'topfans',
        label: isAr ? 'المتصدرين' : 'Top Fans',
        icon: <Trophy className="w-4 h-4 shrink-0" />,
      },
      {
        id: 'threads',
        label: isAr ? 'الثريدات والمقاطع' : 'Threads & Clips',
        icon: <Flame className="w-4 h-4 shrink-0" />,
      },
      {
        id: 'account',
        label: isAr ? 'حسابي والمكافآت' : 'Rewards',
        icon: <UserCircle2 className="w-4 h-4 shrink-0" />,
      },
    ],
    [isAr]
  );

  const activeMoreItem = moreTabs.find((m) => m.id === activeTab);

  const handleOpenDm = (uid?: string) => {
    if (!firebaseUser) {
      onOpenAuth();
      return;
    }
    setDmTargetUid(uid ?? null);
    setDmOpen(true);
  };

  const level = userPublic?.level ?? 1;
  const points = userPublic?.respectPoints ?? 0;

  return (
    <section
      dir={isAr ? 'rtl' : 'ltr'}
      className="max-w-5xl mx-auto space-y-3 sm:space-y-4 pb-8"
    >
      {/* Clean Single-Row Community Header */}
      <div className="rf-surface rounded-2xl p-3 sm:p-4 border border-purple-200/40 dark:border-[#C9A8FF]/15 space-y-3">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <RespectLogo size="sm" showText={false} />
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-black text-[#170A2E] dark:text-white tracking-tight truncate">
                {isAr ? 'مجتمع ريسبكت' : 'RESPECT ZONE'}
              </h1>
              <p className="hidden sm:block text-xs text-[#5A4B78] dark:text-[#C9A8FF]/75 truncate">
                {isAr
                  ? 'الدردشة، التصويتات، الفعاليات، المتصدرين والمكافآت'
                  : 'Chat, polls, events, leaderboard & rewards'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {firebaseUser && isVerified ? (
              <button
                type="button"
                onClick={() => setActiveTab('account')}
                className="rf-surface-soft rounded-xl h-9 px-2.5 flex items-center gap-1.5 text-xs font-bold text-[#170A2E] dark:text-white hover:border-[#8C00FF]/50 transition-colors cursor-pointer"
                title={isAr ? 'نقاطي ومستواي' : 'My points & level'}
              >
                <Award className="w-4 h-4 text-[#2EE6A6] shrink-0" />
                <span className="font-mono-num">
                  {points.toLocaleString('en-US')}
                </span>
                <span className="hidden sm:inline text-[11px] text-[#5A4B78] dark:text-[#C9A8FF]/70 font-mono-num">
                  · LV {level}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="rf-btn-primary rounded-xl h-9 px-3 text-xs font-bold cursor-pointer whitespace-nowrap"
              >
                {isAr ? 'دخول' : 'Sign in'}
              </button>
            )}

            <button
              type="button"
              onClick={() => handleOpenDm()}
              className="rf-surface-soft rounded-xl h-9 px-2.5 flex items-center gap-1.5 text-xs font-bold text-[#170A2E] dark:text-white hover:border-[#8C00FF]/50 transition-colors cursor-pointer"
              aria-label={isAr ? 'الرسائل الخاصة' : 'Direct Messages'}
              title={isAr ? 'الرسائل الخاصة' : 'Direct Messages'}
            >
              <Send className="w-4 h-4 text-[#8C00FF] dark:text-[#C9A8FF] shrink-0" />
              <span className="hidden sm:inline">
                {isAr ? 'الرسائل' : 'DMs'}
              </span>
            </button>
          </div>
        </div>

        {/* Calm Single-Row 5-Slot Navigation (Fits Desktop & Mobile with zero wrapping/clutter) */}
        <div className="flex items-center gap-1.5">
          <nav
            aria-label={isAr ? 'أقسام مجتمع ريسبكت' : 'Community Sections'}
            className="grid grid-cols-4 flex-1 gap-1 sm:gap-1.5"
          >
            {primaryTabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.id);
                    setMoreOpen(false);
                  }}
                  className={`h-10 px-1.5 sm:px-3 rounded-xl text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                    active
                      ? 'rf-btn-primary shadow-sm'
                      : 'rf-surface-soft text-[#3D226B] dark:text-[#D5C9EB] hover:text-[#170A2E] dark:hover:text-white'
                  }`}
                >
                  {tab.icon}
                  <span className="sm:hidden truncate">{tab.shortLabel}</span>
                  <span className="hidden sm:inline truncate">{tab.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Compact "More" Dropdown for Secondary Sections */}
          <div className="relative shrink-0" ref={moreRef}>
            <button
              type="button"
              onClick={() => setMoreOpen((v) => !v)}
              aria-expanded={moreOpen}
              className={`h-10 px-2.5 sm:px-3 rounded-xl text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition-all cursor-pointer whitespace-nowrap ${
                activeMoreItem
                  ? 'rf-btn-primary shadow-sm'
                  : 'rf-surface-soft text-[#3D226B] dark:text-[#D5C9EB] hover:text-[#170A2E] dark:hover:text-white'
              }`}
            >
              {activeMoreItem ? (
                <>
                  {activeMoreItem.icon}
                  <span className="hidden sm:inline">{activeMoreItem.label}</span>
                </>
              ) : (
                <>
                  <MoreHorizontal className="w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline">{isAr ? 'المزيد' : 'More'}</span>
                </>
              )}
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${moreOpen ? 'rotate-180' : ''}`} />
            </button>

            {moreOpen && (
              <div className="absolute end-0 top-12 z-40 w-48 rounded-2xl rf-surface border border-purple-200/50 dark:border-[#C9A8FF]/20 shadow-2xl p-1.5 space-y-0.5">
                {moreTabs.map((item) => {
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(item.id);
                        setMoreOpen(false);
                      }}
                      className={`w-full h-10 px-3 rounded-xl text-xs font-bold flex items-center gap-2.5 transition-colors cursor-pointer ${
                        active
                          ? 'rf-btn-primary'
                          : 'text-[#2E1654] dark:text-[#E2D6FA] hover:bg-purple-500/10'
                      }`}
                    >
                      {item.icon}
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Inline Toast for Community Events */}
      {liveToast && (
        <div className="rf-surface rounded-xl px-4 py-2.5 border border-[#8C00FF]/40 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <MessageCircle className="w-4 h-4 text-[#2EE6A6] shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#170A2E] dark:text-white truncate">
                {liveToast.title}
              </p>
              <p className="text-[11px] text-[#5A4B78] dark:text-[#C9A8FF]/80 truncate">
                {liveToast.body}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={dismissToast}
            className="p-1 rounded-lg hover:bg-white/10 text-[#5A4B78] dark:text-[#C9A8FF] cursor-pointer"
            aria-label={isAr ? 'إغلاق التنبيه' : 'Dismiss'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Active Sub-View */}
      <div className="min-h-[420px]">
        {activeTab === 'chat' && (
          <GroupChatView
            embedded
            onOpenAuth={onOpenAuth}
            onSelectMember={(uid) => setSelectedMemberUid(uid)}
          />
        )}

        {activeTab === 'feed' && (
          <FeedSection
            onOpenAuth={onOpenAuth}
            onSelectMember={(uid) => setSelectedMemberUid(uid)}
            onWatchStream={onWatchStream}
          />
        )}

        {activeTab === 'polls' && (
          <PollsSection
            onOpenAuth={onOpenAuth}
            onSelectMember={(uid) => setSelectedMemberUid(uid)}
          />
        )}

        {activeTab === 'qa' && (
          <QASection
            onOpenAuth={onOpenAuth}
            onSelectMember={(uid) => setSelectedMemberUid(uid)}
          />
        )}

        {activeTab === 'topfans' && (
          <TopFansSection onSelectMember={(uid) => setSelectedMemberUid(uid)} />
        )}

        {activeTab === 'threads' && (
          <ThreadsAnalyticsView onOpenAuth={onOpenAuth} />
        )}

        {activeTab === 'events' && <EventsView />}

        {activeTab === 'account' && (
          <AccountView
            onOpenAuth={onOpenAuth}
            onOpenAdmin={() => onOpenAdmin?.()}
            onOpenLegal={(tab) => setLegalTab(tab)}
          />
        )}
      </div>

      {/* Modals */}
      <DirectMessagesModal
        isOpen={dmOpen}
        onClose={() => setDmOpen(false)}
        initialTargetUid={dmTargetUid}
      />

      <MemberProfileModal
        uid={selectedMemberUid}
        onClose={() => setSelectedMemberUid(null)}
        onOpenDm={(targetUid) => {
          setSelectedMemberUid(null);
          handleOpenDm(targetUid);
        }}
      />

      {legalTab && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setLegalTab(null)}
        >
          <div
            className="rf-surface w-full max-w-lg rounded-2xl p-5 border border-[#C9A8FF]/20 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-black text-[#170A2E] dark:text-white">
                {legalTab === 'rules'
                  ? isAr
                    ? 'قوانين مجتمع ريسبكت'
                    : 'Community Rules'
                  : legalTab === 'privacy'
                  ? isAr
                    ? 'سياسة الخصوصية'
                    : 'Privacy Policy'
                  : isAr
                  ? 'الشروط والأحكام'
                  : 'Terms of Service'}
              </h2>
              <button
                type="button"
                onClick={() => setLegalTab(null)}
                className="p-1.5 rounded-lg hover:bg-white/10 text-[#5A4B78] dark:text-[#C9A8FF] cursor-pointer"
                aria-label={isAr ? 'إغلاق' : 'Close'}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs leading-relaxed text-[#3D226B] dark:text-[#D5C9EB]">
              {legalTab === 'rules'
                ? isAr
                  ? 'الاحترام المتبادل أساس مجتمع ريسبكت. يُمنع السب أو الإزعاج أو الإعلانات غير المصرح بها أو نشر الروابط الضارة. مخالفة القوانين تعرض العضوية للتحذير أو الكتم أو الحظر.'
                  : 'Mutual respect is the foundation of RESPECT ZONE. Harassment, spam, unauthorized ads, and malicious links are prohibited.'
                : legalTab === 'privacy'
                ? isAr
                  ? 'يتم حفظ بيانات ملفك العام فقط للعرض داخل المجتمع، وتُحفظ إعدادات التنبيهات والبريد الإلكتروني بشكل خاص لا يطلع عليه الأعضاء الآخرون.'
                  : 'Only your public profile details are visible to members. Your email and notification settings remain private.'
                : isAr
                  ? 'باستخدامك لمجتمع ريسبكت، فإنك توافق على الالتزام بسياسات المجتمع وإرشادات الاستخدام العادل لنقاط المكافآت والمسابقات.'
                  : 'By using RESPECT ZONE, you agree to follow community policies and fair-use guidelines for rewards and giveaways.'}
            </p>
          </div>
        </div>
      )}

      {firebaseUser && isVerified && userPublic && userPublic.profileSetupDone === false && (
        <ProfileSetupModal
          open
          user={firebaseUser}
          userPublic={userPublic}
          lang={lang}
          onComplete={() => {}}
        />
      )}
    </section>
  );
};

export const RespectCommunityHub: React.FC<RespectCommunityHubProps> = ({
  streams,
  lang,
  initialTab = 'chat',
  onOpenAuth,
  onWatchStream,
  onOpenAdmin,
}) => {
  return (
    <AuthProvider>
      <CommunityProvider externalStreams={streams}>
        <CommunityHubInner
          lang={lang}
          initialTab={initialTab}
          onOpenAuth={onOpenAuth}
          onWatchStream={onWatchStream}
          onOpenAdmin={onOpenAdmin}
        />
      </CommunityProvider>
    </AuthProvider>
  );
};
