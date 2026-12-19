import React, { useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  Flame,
  HelpCircle,
  MessageCircle,
  MessagesSquare,
  Newspaper,
  Send,
  Sparkles,
  Trophy,
  UserCircle2,
  X,
} from 'lucide-react';
import { KickStreamItem, Language } from '../../types';
import { AuthProvider, useAuth } from '../../context/AuthContext';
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
  const [selectedMemberUid, setSelectedMemberUid] = useState<string | null>(null);
  const [dmOpen, setDmOpen] = useState(false);
  const [dmTargetUid, setDmTargetUid] = useState<string | null>(null);
  const [legalTab, setLegalTab] = useState<'rules' | 'privacy' | 'terms' | null>(null);

  const tabs = useMemo<
    { id: CommunityTab; label: string; icon: React.ReactNode }[]
  >(
    () => [
      {
        id: 'chat',
        label: isAr ? 'القروب الرئيسي' : 'Group Chat',
        icon: <MessagesSquare className="w-4 h-4 shrink-0" />,
      },
      {
        id: 'feed',
        label: isAr ? 'الأخبار والنقاشات' : 'Feed',
        icon: <Newspaper className="w-4 h-4 shrink-0" />,
      },
      {
        id: 'polls',
        label: isAr ? 'التصويتات' : 'Polls',
        icon: <BarChart3 className="w-4 h-4 shrink-0" />,
      },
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
        id: 'events',
        label: isAr ? 'الفعاليات والتحديات' : 'Events',
        icon: <Sparkles className="w-4 h-4 shrink-0" />,
      },
      {
        id: 'account',
        label: isAr ? 'حسابي والمكافآت' : 'Rewards',
        icon: <UserCircle2 className="w-4 h-4 shrink-0" />,
      },
    ],
    [isAr]
  );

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
      className="space-y-4 sm:space-y-5 pb-10"
    >
      {/* Unified Community Header Strip */}
      <div className="rf-surface rounded-2xl p-4 sm:p-5 border border-purple-200/50 dark:border-[#C9A8FF]/15 relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -end-24 w-64 h-64 rounded-full bg-[#7A00FF]/15 blur-3xl"
        />
        <div className="relative flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <RespectLogo size="md" showText={false} />
              <div className="min-w-0">
                <h1 className="text-lg sm:text-xl font-black text-[#170A2E] dark:text-white tracking-tight truncate">
                  {isAr ? 'مجتمع ريسبكت' : 'Respect Community'}
                </h1>
                <p className="text-xs text-[#5A4B78] dark:text-[#C9A8FF]/80 truncate">
                  {isAr
                    ? 'الدردشة، التصويتات، الفعاليات، المتصدرين ونظام النقاط والأوسمة في مكان واحد'
                    : 'Chat, polls, events, leaderboards, and rewards under one roof'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {firebaseUser && isVerified ? (
                <button
                  type="button"
                  onClick={() => setActiveTab('account')}
                  className="rf-surface-soft rounded-xl px-3 py-2 flex items-center gap-2 text-xs font-bold text-[#170A2E] dark:text-white hover:border-[#8C00FF]/50 transition-colors cursor-pointer"
                  title={isAr ? 'نقاطي ومستواي' : 'My points & level'}
                >
                  <Award className="w-4 h-4 text-[#2EE6A6] shrink-0" />
                  <span className="font-mono-num">
                    {isAr ? `م ${level}` : `LV ${level}`}
                  </span>
                  <span className="text-[#5A4B78] dark:text-[#C9A8FF]/60">•</span>
                  <span className="font-mono-num text-[#7A00FF] dark:text-[#C9A8FF]">
                    {points.toLocaleString('en-US')}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="rf-btn-primary rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer"
                >
                  {isAr ? 'تسجيل الدخول للمشاركة' : 'Sign in to join'}
                </button>
              )}

              <button
                type="button"
                onClick={() => handleOpenDm()}
                className="rf-surface-soft rounded-xl px-3 py-2 flex items-center gap-1.5 text-xs font-bold text-[#170A2E] dark:text-white hover:border-[#8C00FF]/50 transition-colors cursor-pointer"
                title={isAr ? 'الرسائل الخاصة' : 'Direct Messages'}
              >
                <Send className="w-4 h-4 text-[#8C00FF] dark:text-[#C9A8FF] shrink-0" />
                <span className="hidden sm:inline">
                  {isAr ? 'الرسائل الخاصة' : 'Messages'}
                </span>
              </button>
            </div>
          </div>

          {/* Sub-Tabs Navigation */}
          <nav
            aria-label={isAr ? 'أقسام مجتمع ريسبكت' : 'Respect Community Sections'}
            className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
          >
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`shrink-0 flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                    active
                      ? 'rf-btn-primary border-transparent shadow-[0_6px_18px_rgba(122,0,255,0.28)]'
                      : 'rf-surface-soft border-purple-200/40 dark:border-white/10 text-[#3D226B] dark:text-[#D5C9EB] hover:border-[#8C00FF]/45 hover:text-[#170A2E] dark:hover:text-white'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Inline Toast for Community Events */}
      {liveToast && (
        <div className="rf-surface rounded-xl px-4 py-3 border border-[#8C00FF]/40 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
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
                  : 'Mutual respect is the foundation of Respect Community. Harassment, spam, unauthorized ads, and malicious links are prohibited.'
                : legalTab === 'privacy'
                ? isAr
                  ? 'يتم حفظ بيانات ملفك العام فقط للعرض داخل المجتمع، وتُحفظ إعدادات التنبيهات والبريد الإلكتروني بشكل خاص لا يطلع عليه الأعضاء الآخرون.'
                  : 'Only your public profile details are visible to members. Your email and notification settings remain private.'
                : isAr
                  ? 'باستخدامك لمجتمع ريسبكت، فإنك توافق على الالتزام بسياسات المجتمع وإرشادات الاستخدام العادل لنقاط المكافآت والمسابقات.'
                  : 'By using Respect Community, you agree to follow community policies and fair-use guidelines for rewards and giveaways.'}
            </p>
          </div>
        </div>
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
