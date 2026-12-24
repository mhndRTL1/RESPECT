import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  AtSign,
  BarChart3,
  BellOff,
  BellRing,
  Check,
  ChevronUp,
  ExternalLink,
  EyeOff,
  Flag,
  Heart,
  HelpCircle,
  ImagePlus,
  Link2,
  Loader2,
  Lock,
  Megaphone,
  MessageSquare,
  Mic,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Radio,
  Reply,
  Search,
  Send,
  Shield,
  ShieldAlert,
  Smile,
  SmilePlus,
  Square,
  Trash2,
  Trophy,
  Unlock,
  User,
  Volume2,
  X,
} from 'lucide-react';
import { collection, getDocs, limit, query } from 'firebase/firestore';
import { motion, useReducedMotion } from 'motion/react';
import { auth, db } from '../../lib/firebase';
import { COLOR_CLASS_MAP, FRAME_CLASS_MAP } from '../../lib/communityGamification';
import { ARABIC_MEMES, ArabicMemeItem } from '../../lib/communityMemes';
import { uploadCommunityMedia, uploadVoiceNote } from '../../lib/communityMediaUpload';
import { SOUNDBOARD_ITEMS, playSoundboardEffect } from '../../lib/communitySoundboard';
import { useAuth } from '../../context/AuthContext';
import { useCommunity } from '../../context/CommunityContext';
import {
  CommunityMemeSubmission,
  GroupMessage,
  NotificationType,
  SCHEMA_LIMITS,
  UserPublic,
  containsBlockedWord,
  sanitizeSafeHttpUrl,
  sanitizeSafeMediaUrl,
} from '../../types/community';
import { PollsSection } from './PollsSection';
import { QASection } from './QASection';
import { AdminCrownSvg, ModShieldSvg, RespectLogo } from './RespectLogo';
import { TopFansSection } from './TopFansSection';
import { ArchivedMessagesModal, purgeExpiredArchivedMessages } from './ArchivedMessagesModal';

const VoiceNotePlayer = lazy(() =>
  import('./VoiceNotePlayer').then((m) => ({ default: m.VoiceNotePlayer }))
);
const EmojiPicker = lazy(() => import('emoji-picker-react'));

interface GroupChatViewProps {
  onOpenAuth: () => void;
  onSelectMember: (uid: string) => void;
  deepLinkQuestionId?: string | null;
  embedded?: boolean;
}

type HubTab = 'chat' | 'polls' | 'qa' | 'topfans';
type MemeFilter = 'gifs' | 'all' | ArabicMemeItem['category'] | 'community';

interface LiveGifItem {
  id: string;
  title: string;
  previewUrl: string;
  mediaUrl: string;
  source: string;
}

function renderTextWithMentions(raw: string): React.ReactNode {
  const parts = raw.split(/(@[a-zA-Z0-9_.]{2,32})/g);
  return parts.map((part, idx) =>
    /^@[a-zA-Z0-9_.]{2,32}$/.test(part) ? (
      <span
        key={idx}
        dir="ltr"
        className="inline-block font-semibold text-[#9730FF] bg-[#9730FF]/12 rounded px-1 mx-0.5"
      >
        {part}
      </span>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

export const GroupChatView: React.FC<GroupChatViewProps> = ({
  onOpenAuth,
  onSelectMember,
  deepLinkQuestionId,
  embedded = false,
}) => {
  const [showStaffTools, setShowStaffTools] = useState(false);
  const { firebaseUser, isVerified, isAdmin, isModerator, isBanned, isMuted, hasPermission, dataSaver } =
    useAuth();
  const {
    settings,
    groupMessages,
    groupLoading,
    hasMoreMessages,
    loadOlderMessages,
    groupLikedIds,
    myReactionKeys,
    polls,
    questions,
    kickChannels,
    sendGroupMessage,
    editGroupMessage,
    toggleGroupLike,
    toggleGroupReaction,
    togglePinGroupMessage,
    hideGroupMessage,
    deleteGroupMessage,
    moderateMemberMute,
    submitReport,
    saveSiteSettings,
    sendBroadcastNotification,
    syncAllKickChannels,
    fetchCommunityMemes,
    submitCommunityMeme,
  } = useCommunity();

  const shouldReduceMotion = useReducedMotion();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const memeFileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const voiceChunksRef = useRef<Blob[]>([]);
  const voiceBytesRef = useRef(0);
  const voiceCancelRef = useRef(false);
  const voiceStreamRef = useRef<MediaStream | null>(null);
  const voiceTimerRef = useRef<number | null>(null);
  const voiceSecondsRef = useRef(0);

  useEffect(() => {
    return () => {
      if (voiceTimerRef.current) {
        window.clearInterval(voiceTimerRef.current);
        voiceTimerRef.current = null;
      }
      voiceCancelRef.current = true;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      if (voiceStreamRef.current) {
        voiceStreamRef.current.getTracks().forEach((t) => t.stop());
        voiceStreamRef.current = null;
      }
    };
  }, []);

  const [activeHubTab, setActiveHubTab] = useState<HubTab>(
    deepLinkQuestionId ? 'qa' : 'chat'
  );

  useEffect(() => {
    if (deepLinkQuestionId) {
      setActiveHubTab('qa');
    }
  }, [deepLinkQuestionId]);

  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<{ id: string; authorName: string; preview: string } | null>(
    null
  );
  const [mediaFileUrl, setMediaFileUrl] = useState('');
  const [mediaType, setMediaType] = useState<'none' | 'image' | 'video'>('none');
  const [uploadingMedia, setUploadingMedia] = useState(false);

  const [showLinkInput, setShowLinkInput] = useState(false);
  const [linkUrlInput, setLinkUrlInput] = useState('');
  const [attachedLinkUrl, setAttachedLinkUrl] = useState('');
  const [attachedLinkTitle, setAttachedLinkTitle] = useState('');
  const [fetchingLink, setFetchingLink] = useState(false);
  const [showPinnedList, setShowPinnedList] = useState(true);

  // Advanced Chat Search (#17)
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchDate, setSearchDate] = useState('');

  // @Mentions (#12)
  const [mentionCache, setMentionCache] = useState<Array<{ uid: string; displayName: string; handle: string }>>([]);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);

  // Emoji Reactions Picker (#13)
  const [reactionTargetId, setReactionTargetId] = useState<string | null>(null);

  // Edit Message Inline (#20)
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Voice Note Recorder (#11)
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [voiceSeconds, setVoiceSeconds] = useState(0);

  // Soundboard (#88)
  const [showSoundboard, setShowSoundboard] = useState(false);

  // Data saver video reveal per message ID
  const [revealedVideoIds, setRevealedVideoIds] = useState<Record<string, boolean>>({});

  // Memes & Global Searchable GIF Drawer (#18, #89)
  const [showMemesDrawer, setShowMemesDrawer] = useState(false);
  const [memeFilter, setMemeFilter] = useState<MemeFilter>('gifs');
  const [gifQuery, setGifQuery] = useState('');
  const [gifItems, setGifItems] = useState<LiveGifItem[]>([]);
  const [gifLoading, setGifLoading] = useState(false);
  const [communityMemes, setCommunityMemes] = useState<CommunityMemeSubmission[]>([]);
  const [showMemeSubmitForm, setShowMemeSubmitForm] = useState(false);
  const [newMemeLabel, setNewMemeLabel] = useState('');
  const [newMemeUrl, setNewMemeUrl] = useState('');
  const [submittingMeme, setSubmittingMeme] = useState(false);
  const [modMenuMsgId, setModMenuMsgId] = useState<string | null>(null);

  const [sending, setSending] = useState(false);
  const [feedbackError, setFeedbackError] = useState('');
  const [feedbackSuccess, setFeedbackSuccess] = useState('');

  const [reportingMsg, setReportingMsg] = useState<GroupMessage | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);

  // In-Community Staff Quick Broadcast & Status Bar
  const [showQuickBroadcast, setShowQuickBroadcast] = useState(false);
  const [notifTitle, setNotifTitle] = useState('');
  const [notifBody, setNotifBody] = useState('');
  const [notifType, setNotifType] = useState<NotificationType>('announcement');
  const [sendingBroadcast, setSendingBroadcast] = useState(false);
  const [checkingKick, setCheckingKick] = useState(false);
  const [togglingDiscussions, setTogglingDiscussions] = useState(false);

  const [mentionsOnly, setMentionsOnly] = useState(false);
  const [groupMuteUntil, setGroupMuteUntil] = useState<number>(() => {
    try {
      const raw = Number(localStorage.getItem('rf_group_mute_until_v1') || 0);
      return Number.isFinite(raw) ? raw : 0;
    } catch {
      return 0;
    }
  });
  const [showMuteMenu, setShowMuteMenu] = useState(false);
  const [slowCooldownSec, setSlowCooldownSec] = useState(0);
  const [failedVoiceDraft, setFailedVoiceDraft] = useState<{
    blob: Blob;
    durationSec: number;
    error: string;
  } | null>(null);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [modNotices, setModNotices] = useState<Array<{ id: string; text: string }>>([]);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);

  useEffect(() => {
    if (slowCooldownSec <= 0) return;
    const id = window.setInterval(() => {
      setSlowCooldownSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [slowCooldownSec]);

  const setMuteDuration = (hours: number | 'forever' | 0) => {
    const until =
      hours === 0
        ? 0
        : hours === 'forever'
          ? Date.now() + 100 * 365 * 24 * 60 * 60 * 1000
          : Date.now() + hours * 60 * 60 * 1000;
    setGroupMuteUntil(until);
    setShowMuteMenu(false);
    try {
      if (until === 0) localStorage.removeItem('rf_group_mute_until_v1');
      else localStorage.setItem('rf_group_mute_until_v1', String(until));
    } catch {
      // ignore
    }
  };

  const isGroupMuted = groupMuteUntil > Date.now();

  const pinnedMessages = useMemo(
    () => groupMessages.filter((m) => m.isPinned),
    [groupMessages]
  );

  const authorMessageCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const m of groupMessages) {
      map[m.authorId] = (map[m.authorId] || 0) + 1;
    }
    return map;
  }, [groupMessages]);

  const myMentionToken = useMemo(() => {
    const name = (firebaseUser?.displayName || '').trim().toLowerCase();
    const emailPrefix = (firebaseUser?.email || '').split('@')[0]?.toLowerCase() || '';
    return { name, emailPrefix };
  }, [firebaseUser]);

  const mentionsCount = useMemo(() => {
    if (!firebaseUser) return 0;
    return groupMessages.filter((m) => {
      if (m.authorId === firebaseUser.uid) return false;
      const body = (m.text || '').toLowerCase();
      if (!body.includes('@')) return false;
      if (myMentionToken.name && body.includes(`@${myMentionToken.name}`)) return true;
      if (myMentionToken.emailPrefix && body.includes(`@${myMentionToken.emailPrefix}`)) return true;
      return false;
    }).length;
  }, [groupMessages, firebaseUser, myMentionToken]);

  const visibleMessages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return groupMessages.filter((m) => {
      if (mentionsOnly && firebaseUser) {
        const body = (m.text || '').toLowerCase();
        const hitName = myMentionToken.name && body.includes(`@${myMentionToken.name}`);
        const hitEmail = myMentionToken.emailPrefix && body.includes(`@${myMentionToken.emailPrefix}`);
        if (!hitName && !hitEmail && m.replyToAuthor !== firebaseUser.displayName) return false;
      }
      if (q) {
        const hay = `${m.authorName} ${m.text} ${m.linkTitle}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (searchDate && m.createdAt?.toDate) {
        const iso = m.createdAt.toDate().toISOString().slice(0, 10);
        if (iso !== searchDate) return false;
      }
      return true;
    });
  }, [groupMessages, searchQuery, searchDate, mentionsOnly, firebaseUser, myMentionToken]);

  useEffect(() => {
    if (!showMemesDrawer) return;
    let active = true;
    fetchCommunityMemes(false)
      .then((list) => {
        if (active) setCommunityMemes(list);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [showMemesDrawer, fetchCommunityMemes]);

  // Twitter-style live global + Arabic GIF search (#18)
  useEffect(() => {
    if (!showMemesDrawer || memeFilter !== 'gifs') return;
    let active = true;
    const timer = window.setTimeout(async () => {
      setGifLoading(true);
      try {
        const q = gifQuery.trim();
        const url = q ? `/api/gifs/search?q=${encodeURIComponent(q)}` : '/api/gifs/trending';
        const res = await fetch(url);
        if (!res.ok) return;
        const data = (await res.json()) as { items?: LiveGifItem[] };
        if (active && Array.isArray(data.items)) {
          setGifItems(data.items);
        }
      } catch {
        // Ignore transient GIF search errors
      } finally {
        if (active) setGifLoading(false);
      }
    }, gifQuery.trim() ? 320 : 0);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [showMemesDrawer, memeFilter, gifQuery]);

  useEffect(() => {
    return () => {
      if (voiceTimerRef.current) window.clearInterval(voiceTimerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  const ensureMentionListLoaded = async () => {
    if (mentionCache.length > 0) return;
    try {
      const snap = await getDocs(query(collection(db, 'usersPublic'), limit(40)));
      const rows = snap.docs
        .map((d) => d.data() as UserPublic)
        .filter((u) => Boolean(u.handle))
        .map((u) => ({ uid: u.uid, displayName: u.displayName, handle: u.handle }));
      setMentionCache(rows);
    } catch {
      // Ignore mention cache load failure
    }
  };

  const filteredMentions = useMemo(() => {
    if (mentionQuery === null) return [];
    const q = mentionQuery.toLowerCase();
    return mentionCache
      .filter((u) => u.handle.toLowerCase().includes(q) || u.displayName.toLowerCase().includes(q))
      .slice(0, 6);
  }, [mentionQuery, mentionCache]);

  const filteredMemes = useMemo(() => {
    if (memeFilter === 'community' || memeFilter === 'gifs') return [];
    if (memeFilter === 'all') return ARABIC_MEMES;
    return ARABIC_MEMES.filter((m) => m.category === memeFilter);
  }, [memeFilter]);

  const canPin = hasPermission('pinMessages');
  const canModerate = hasPermission('deleteOrHideContent');
  const canMuteOrBan = hasPermission('muteOrBan');
  const canManageSettings = hasPermission('manageSettings');
  const canBroadcast = hasPermission('sendGlobalNotifications');
  const canCheckKick = hasPermission('manageNewsAndStreams');
  const isStaff = isAdmin || isModerator;

  useEffect(() => {
    if (!canModerate) return;
    void purgeExpiredArchivedMessages(false);
  }, [canModerate]);

  const formatTime = (msg: GroupMessage) => {
    if (!msg.createdAt?.toDate) return 'الآن';
    return new Intl.DateTimeFormat('ar-SA', {
      hour: '2-digit',
      minute: '2-digit',
    }).format(msg.createdAt.toDate());
  };

  const handleTextChange = (val: string) => {
    setText(val);
    const match = val.match(/(?:^|\s)@([a-zA-Z0-9_.]{0,24})$/);
    if (match) {
      setMentionQuery(match[1]);
      ensureMentionListLoaded();
    } else {
      setMentionQuery(null);
    }
  };

  const applyMention = (handle: string) => {
    setText((prev) => prev.replace(/(?:^|\s)@([a-zA-Z0-9_.]{0,24})$/, (full) => {
      const prefix = full.startsWith(' ') ? ' ' : '';
      return `${prefix}@${handle} `;
    }));
    setMentionQuery(null);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!firebaseUser || !isVerified) {
      onOpenAuth();
      return;
    }

    setFeedbackError('');
    setUploadingMedia(true);
    try {
      const uploaded = await uploadCommunityMedia(file, firebaseUser.uid, 'uploads');
      setMediaFileUrl(uploaded.url);
      setMediaType(uploaded.mediaType);
      setShowMemesDrawer(false);
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : 'تعذر رفع الوسائط.');
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleMemeFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !firebaseUser) return;
    setFeedbackError('');
    setSubmittingMeme(true);
    try {
      const uploaded = await uploadCommunityMedia(file, firebaseUser.uid, 'memes');
      setNewMemeUrl(uploaded.url);
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : 'تعذر رفع صورة الميم.');
    } finally {
      setSubmittingMeme(false);
    }
  };

  const handleSubmitCommunityMeme = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !isVerified) {
      onOpenAuth();
      return;
    }
    setSubmittingMeme(true);
    setFeedbackError('');
    setFeedbackSuccess('');
    try {
      const created = await submitCommunityMeme(newMemeLabel, newMemeUrl);
      setNewMemeLabel('');
      setNewMemeUrl('');
      setShowMemeSubmitForm(false);
      if (created.status === 'approved') {
        setCommunityMemes((prev) => [created, ...prev]);
        setFeedbackSuccess('تمت إضافة الميم إلى مكتبة المجتمع فوراً.');
      } else {
        setFeedbackSuccess('تم إرسال اقتراح الميم لمراجعة المشرفين.');
      }
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : 'تعذر إرسال الميم.');
    } finally {
      setSubmittingMeme(false);
    }
  };

  const stopVoiceRecording = () => {
    if (voiceTimerRef.current) {
      window.clearInterval(voiceTimerRef.current);
      voiceTimerRef.current = null;
    }
    voiceCancelRef.current = false;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    setIsRecordingVoice(false);
  };

  const cancelVoiceRecording = () => {
    if (voiceTimerRef.current) {
      window.clearInterval(voiceTimerRef.current);
      voiceTimerRef.current = null;
    }
    voiceCancelRef.current = true;
    voiceChunksRef.current = [];
    voiceBytesRef.current = 0;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    if (voiceStreamRef.current) {
      voiceStreamRef.current.getTracks().forEach((t) => t.stop());
      voiceStreamRef.current = null;
    }
    setIsRecordingVoice(false);
    setVoiceSeconds(0);
  };

  const startVoiceRecording = async () => {
    if (!firebaseUser) {
      setFeedbackError('يرجى تسجيل الدخول أولاً لإرسال بصمة صوتية.');
      onOpenAuth();
      return;
    }
    if (!isVerified) {
      setFeedbackError('يرجى تأكيد حسابك (البريد الإلكتروني) قبل إرسال بصمة صوتية.');
      onOpenAuth();
      return;
    }
    if (
      typeof window === 'undefined' ||
      typeof MediaRecorder === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setFeedbackError('تسجيل البصمة الصوتية غير مدعوم على هذا المتصفح. جرّب Chrome أو Safari الحديث.');
      return;
    }
    setFeedbackError('');
    setFeedbackSuccess('');

    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      voiceStreamRef.current = stream;

      const mimeCandidates = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg;codecs=opus',
        'audio/ogg',
      ];
      const preferredMime =
        typeof MediaRecorder.isTypeSupported === 'function'
          ? mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || ''
          : '';

      let recorder: MediaRecorder;
      try {
        const opts: MediaRecorderOptions = { audioBitsPerSecond: 32000 };
        if (preferredMime) opts.mimeType = preferredMime;
        recorder = new MediaRecorder(stream, opts);
      } catch {
        recorder = preferredMime
          ? new MediaRecorder(stream, { mimeType: preferredMime })
          : new MediaRecorder(stream);
      }

      voiceChunksRef.current = [];
      voiceBytesRef.current = 0;
      voiceCancelRef.current = false;
      voiceSecondsRef.current = 0;
      setVoiceSeconds(0);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          voiceChunksRef.current.push(ev.data);
          voiceBytesRef.current += ev.data.size;
          // Auto-stop gracefully before hitting Firestore 600 KB document limit
          if (voiceBytesRef.current >= 520 * 1024 && recorder.state !== 'inactive') {
            stopVoiceRecording();
          }
        }
      };

      recorder.onerror = () => {
        if (voiceTimerRef.current) {
          window.clearInterval(voiceTimerRef.current);
          voiceTimerRef.current = null;
        }
        stream?.getTracks().forEach((t) => t.stop());
        voiceStreamRef.current = null;
        setIsRecordingVoice(false);
        setFeedbackError('حدث خطأ أثناء تسجيل الصوت. أعد المحاولة.');
      };

      recorder.onstop = async () => {
        stream?.getTracks().forEach((t) => t.stop());
        if (voiceStreamRef.current === stream) {
          voiceStreamRef.current = null;
        }
        if (voiceCancelRef.current) {
          voiceChunksRef.current = [];
          voiceBytesRef.current = 0;
          return;
        }
        const duration = Math.min(60, Math.max(1, voiceSecondsRef.current));
        const finalMime = recorder.mimeType || preferredMime || 'audio/webm';
        const blob = new Blob(voiceChunksRef.current, { type: finalMime });
        voiceChunksRef.current = [];
        voiceBytesRef.current = 0;

        if (blob.size < 250) {
          setFeedbackError('المقطع الصوتي قصير جداً أو فارغ. اضغط وتحدث لبضع ثوانٍ.');
          return;
        }

        setUploadingMedia(true);
        try {
          const url = await uploadVoiceNote(blob, firebaseUser.uid);
          await sendGroupMessage({
            text: '',
            mediaUrl: url,
            mediaType: 'audio',
            audioDurationSec: duration,
            replyTo,
          });
          setFailedVoiceDraft(null);
          setReplyTo(null);
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'تعذر إرسال البصمة الصوتية.';
          setFailedVoiceDraft({ blob, durationSec: duration, error: msg });
          setFeedbackError(msg);
        } finally {
          setUploadingMedia(false);
        }
      };

      mediaRecorderRef.current = recorder;
      // Use a 250ms timeslice so mobile Safari/Chrome flush chunks reliably before stop
      recorder.start(250);
      setIsRecordingVoice(true);

      voiceTimerRef.current = window.setInterval(() => {
        voiceSecondsRef.current += 1;
        setVoiceSeconds(voiceSecondsRef.current);
        if (voiceSecondsRef.current >= 25) {
          stopVoiceRecording();
        }
      }, 1000);
    } catch (err) {
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
        voiceStreamRef.current = null;
      }
      const errName = err instanceof DOMException ? err.name : '';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        setFeedbackError('تم رفض صلاحية الميكروفون. فعّل الميكروفون من إعدادات المتصفح ثم أعد المحاولة.');
      } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        setFeedbackError('لم يتم العثور على ميكروفون متصل بجهازك.');
      } else if (errName === 'NotReadableError' || errName === 'TrackStartError') {
        setFeedbackError('الميكروفون مستخدم حالياً في تطبيق آخر. أغلقه وحاول مجدداً.');
      } else {
        setFeedbackError('يرجى السماح بالوصول للميكروفون لتسجيل بصمة صوتية.');
      }
    }
  };

  const handleAttachLink = async () => {
    const safe = sanitizeSafeHttpUrl(linkUrlInput);
    if (!safe) {
      setFeedbackError('أدخل رابطاً صالحاً يبدأ بـ https:// أو http://');
      return;
    }
    setFeedbackError('');
    setFetchingLink(true);
    try {
      const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
      const res = await fetch('/api/link-preview', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ url: safe }),
      });
      if (res.ok) {
        const data = (await res.json()) as { title?: string; url?: string };
        setAttachedLinkUrl(data.url || safe);
        setAttachedLinkTitle(data.title || new URL(safe).hostname);
      } else {
        setAttachedLinkUrl(safe);
        setAttachedLinkTitle(new URL(safe).hostname);
      }
      setLinkUrlInput('');
      setShowLinkInput(false);
    } catch {
      setAttachedLinkUrl(safe);
      setAttachedLinkTitle(new URL(safe).hostname);
      setShowLinkInput(false);
    } finally {
      setFetchingLink(false);
    }
  };

  const handleSendMeme = async (imageUrl: string, caption: string) => {
    setFeedbackError('');
    setFeedbackSuccess('');
    if (!firebaseUser || !isVerified) {
      onOpenAuth();
      return;
    }
    setSending(true);
    setShowMemesDrawer(false);
    try {
      await sendGroupMessage({
        text: '',
        mediaUrl: imageUrl,
        mediaType: 'image',
        linkTitle: caption,
        replyTo,
      });
      setReplyTo(null);
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : 'تعذر إرسال الميم.');
    } finally {
      setSending(false);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedbackError('');
    setFeedbackSuccess('');

    if (!firebaseUser || !isVerified) {
      onOpenAuth();
      return;
    }

    const blocked = containsBlockedWord(text, settings.blockedWords);
    if (blocked) {
      setFeedbackError(`الرسالة تحتوي على كلمة غير مسموح بها ("${blocked}").`);
      return;
    }

    setSending(true);
    try {
      await sendGroupMessage({
        text,
        mediaUrl: mediaFileUrl,
        mediaType,
        linkUrl: attachedLinkUrl,
        linkTitle: attachedLinkTitle,
        replyTo,
      });
      setText('');
      setMentionQuery(null);
      setMediaFileUrl('');
      setMediaType('none');
      setAttachedLinkUrl('');
      setAttachedLinkTitle('');
      setReplyTo(null);
      if (!isStaff && (settings.slowModeSeconds || 0) > 0) {
        setSlowCooldownSec(settings.slowModeSeconds || 0);
      }
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : 'فشل إرسال الرسالة، حاول مجدداً.');
    } finally {
      setSending(false);
    }
  };

  const handleRetryFailedVoice = async () => {
    if (!failedVoiceDraft || !firebaseUser) return;
    setUploadingMedia(true);
    setFeedbackError('');
    try {
      const url = await uploadVoiceNote(failedVoiceDraft.blob, firebaseUser.uid);
      await sendGroupMessage({
        text: '',
        mediaUrl: url,
        mediaType: 'audio',
        audioDurationSec: failedVoiceDraft.durationSec,
        replyTo,
      });
      setFailedVoiceDraft(null);
      setReplyTo(null);
      setFeedbackSuccess('تمت إعادة إرسال البصمة الصوتية بنجاح.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذرت إعادة إرسال البصمة الصوتية.';
      setFailedVoiceDraft((prev) => (prev ? { ...prev, error: msg } : null));
      setFeedbackError(msg);
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleSaveEdit = async (messageId: string) => {
    setSavingEdit(true);
    setFeedbackError('');
    try {
      await editGroupMessage(messageId, editingDraft);
      setEditingMsgId(null);
      setEditingDraft('');
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : 'تعذر تعديل الرسالة.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleSafeAction = async (fn: () => Promise<void>, fallbackErr: string) => {
    setFeedbackError('');
    try {
      await fn();
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : fallbackErr);
    }
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportingMsg) return;
    setSubmittingReport(true);
    setFeedbackError('');
    try {
      await submitReport('message', reportingMsg.id, reportReason);
      setReportingMsg(null);
      setReportReason('');
      setFeedbackSuccess('تم إرسال البلاغ لمراجعة المشرفين.');
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : 'تعذر إرسال البلاغ.');
    } finally {
      setSubmittingReport(false);
    }
  };

  const handleToggleDiscussions = async () => {
    setFeedbackError('');
    setFeedbackSuccess('');
    setTogglingDiscussions(true);
    try {
      const next = !settings.allowMemberDiscussions;
      await saveSiteSettings({
        ...settings,
        allowMemberDiscussions: next,
      });
      setFeedbackSuccess(next ? 'تم فتح نقاشات وتصويتات الأعضاء.' : 'تم إغلاق نشر النقاشات الجديدة مؤقتاً.');
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : 'تعذر تحديث الإعداد.');
    } finally {
      setTogglingDiscussions(false);
    }
  };

  const handleToggleLockdown = async () => {
    setFeedbackError('');
    setFeedbackSuccess('');
    setTogglingDiscussions(true);
    try {
      const next = !settings.chatLockdown;
      await saveSiteSettings({
        ...settings,
        chatLockdown: next,
      });
      setFeedbackSuccess(next ? 'تم تفعيل قفل القروب الرئيسي مؤقتاً.' : 'تم فتح الدردشة في القروب الرئيسي.');
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : 'تعذر تغيير قفل القروب.');
    } finally {
      setTogglingDiscussions(false);
    }
  };

  const handleQuickKickProbe = async () => {
    if (kickChannels.length === 0) return;
    setCheckingKick(true);
    setFeedbackError('');
    setFeedbackSuccess('');
    try {
      const summary = await syncAllKickChannels(true);
      setFeedbackSuccess(
        summary.liveCount > 0
          ? `تم فحص ${summary.checked} قناة KICK — يوجد ${summary.liveCount} بث مباشر الآن!`
          : `تم فحص ${summary.checked} قناة KICK — لا يوجد بث مباشر حالياً.`
      );
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : 'تعذر فحص حالة KICK.');
    } finally {
      setCheckingKick(false);
    }
  };

  const handleQuickBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    setSendingBroadcast(true);
    setFeedbackError('');
    setFeedbackSuccess('');
    try {
      await sendBroadcastNotification({
        title: notifTitle,
        body: notifBody,
        type: notifType,
      });
      setNotifTitle('');
      setNotifBody('');
      setShowQuickBroadcast(false);
      setFeedbackSuccess('تم بث الإشعار العام لجميع أعضاء المجتمع فوراً.');
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : 'تعذر إرسال الإشعار العام.');
    } finally {
      setSendingBroadcast(false);
    }
  };

  const hubTabs: Array<{
    id: HubTab;
    label: string;
    icon: React.ReactNode;
    count?: number;
  }> = [
    { id: 'chat', label: 'القروب', icon: <MessageSquare className="w-3.5 h-3.5" />, count: groupMessages.length },
    { id: 'polls', label: 'التصويت', icon: <BarChart3 className="w-3.5 h-3.5" />, count: polls.length },
    { id: 'qa', label: 'سؤال وجواب', icon: <HelpCircle className="w-3.5 h-3.5" />, count: questions.length },
    { id: 'topfans', label: 'المتصدرين', icon: <Trophy className="w-3.5 h-3.5" /> },
  ];

  const slowModeSec = settings.slowModeSeconds || 0;
  const isChatLocked = Boolean(settings.chatLockdown);

  return (
    <section className={embedded ? 'w-full space-y-3' : 'max-w-4xl mx-auto space-y-3 sm:space-y-4'}>
      {/* Sub-Tabs Navigation Bar (hidden when embedded inside RespectCommunityHub) */}
      {!embedded && (
        <div className="grid grid-cols-4 gap-1.5 rounded-2xl bg-[#19181F] border border-white/10 p-1.5">
          {hubTabs.map((tab) => {
            const active = activeHubTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveHubTab(tab.id)}
                className={`min-h-[42px] px-2 rounded-xl text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1 sm:gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#9730FF] text-white shadow-sm'
                    : 'text-zinc-400 hover:text-white hover:bg-white/5'
                }`}
              >
                {tab.icon}
                <span className="truncate">{tab.label}</span>
                {tab.count !== undefined && tab.count > 0 && (
                  <span
                    className={`hidden sm:inline font-mono-num text-[10px] ${
                      active ? 'text-white/90' : 'text-zinc-500'
                    }`}
                  >
                    ({tab.count})
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Compact Collapsible Staff Quick Control Toggle */}
      {isStaff && (
        <div className="space-y-2">
          <div className="flex items-center justify-end">
            <button
              type="button"
              onClick={() => setShowStaffTools((v) => !v)}
              className="h-8 px-3 rounded-xl bg-[#19181F] border border-[#9730FF]/35 hover:border-[#9730FF]/60 text-[11px] font-bold text-[#C9A8FF] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Shield className="w-3.5 h-3.5 shrink-0" />
              <span>{showStaffTools ? 'إخفاء أدوات الإشراف' : 'أدوات الإشراف'}</span>
            </button>
          </div>
          {showStaffTools && (
            <div className="rounded-2xl bg-[#19181F] border border-[#9730FF]/35 px-3.5 py-2.5 flex flex-wrap items-center gap-1.5">
              {canBroadcast && (
                <button
                  type="button"
                  onClick={() => setShowQuickBroadcast((v) => !v)}
                  className="min-h-[34px] px-3 rounded-xl bg-[#9730FF]/20 hover:bg-[#9730FF]/30 border border-[#9730FF]/40 text-[11px] font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Megaphone className="w-3.5 h-3.5 text-[#9730FF]" />
                  <span>بث إشعار فوري</span>
                </button>
              )}

              {canManageSettings && (
                <>
                  <button
                    type="button"
                    disabled={togglingDiscussions}
                    onClick={handleToggleDiscussions}
                    className="min-h-[34px] px-3 rounded-xl bg-[#08080B] hover:bg-white/5 border border-white/15 text-[11px] font-semibold text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {settings.allowMemberDiscussions ? (
                      <Lock className="w-3.5 h-3.5 text-amber-400" />
                    ) : (
                      <Unlock className="w-3.5 h-3.5 text-emerald-400" />
                    )}
                    <span>{settings.allowMemberDiscussions ? 'إغلاق النقاشات' : 'فتح النقاشات'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={togglingDiscussions}
                    onClick={handleToggleLockdown}
                    className={`min-h-[34px] px-3 rounded-xl border text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                      isChatLocked
                        ? 'bg-red-500/20 border-red-500/40 text-red-200'
                        : 'bg-[#08080B] hover:bg-white/5 border-white/15 text-zinc-200'
                    }`}
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>{isChatLocked ? 'فتح القروب' : 'قفل القروب'}</span>
                  </button>
                </>
              )}

              {canModerate && (
                <button
                  type="button"
                  onClick={() => setArchiveOpen(true)}
                  className="min-h-[34px] px-3 rounded-xl bg-[#08080B] hover:bg-white/5 border border-white/15 text-[11px] font-semibold text-amber-200 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Archive className="w-3.5 h-3.5 text-amber-300" />
                  <span>الأرشيف (7 أيام)</span>
                </button>
              )}

              {canCheckKick && kickChannels.length > 0 && (
                <button
                  type="button"
                  disabled={checkingKick}
                  onClick={handleQuickKickProbe}
                  className="min-h-[34px] px-3 rounded-xl bg-[#08080B] hover:bg-white/5 border border-white/15 text-[11px] font-semibold text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Radio className={`w-3.5 h-3.5 text-emerald-400 ${checkingKick ? 'animate-spin' : ''}`} />
                  <span>{checkingKick ? 'جاري الفحص...' : 'فحص KICK الآن'}</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Quick Broadcast Modal/Card inside Community */}
      {showQuickBroadcast && canBroadcast && (
        <form
          onSubmit={handleQuickBroadcast}
          className="rounded-2xl bg-[#19181F] border border-[#9730FF]/50 p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-xs sm:text-sm font-bold text-[#F5F4F9]">إرسال إشعار فوري للجميع</h3>
            <button
              type="button"
              onClick={() => setShowQuickBroadcast(false)}
              className="text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="text"
              required
              minLength={2}
              maxLength={SCHEMA_LIMITS.NOTIF_TITLE_MAX}
              value={notifTitle}
              onChange={(e) => setNotifTitle(e.target.value)}
              placeholder="عنوان التنبيه..."
              className="sm:col-span-2 min-h-[42px] rounded-xl bg-[#08080B] border border-white/10 focus:border-[#9730FF] focus:outline-none px-3.5 text-xs sm:text-sm text-white"
            />
            <select
              value={notifType}
              onChange={(e) => setNotifType(e.target.value as NotificationType)}
              className="min-h-[42px] rounded-xl bg-[#08080B] border border-white/10 px-3 text-xs text-white"
            >
              <option value="announcement">إعلان هام</option>
              <option value="stream">بث مباشر</option>
              <option value="news">خبر جديد</option>
              <option value="system">تنبيه إداري</option>
            </select>
          </div>
          <textarea
            required
            minLength={2}
            maxLength={SCHEMA_LIMITS.NOTIF_BODY_MAX}
            rows={2}
            value={notifBody}
            onChange={(e) => setNotifBody(e.target.value)}
            placeholder="نص التنبيه الذي سيصل للأعضاء..."
            className="w-full rounded-xl bg-[#08080B] border border-white/10 focus:border-[#9730FF] focus:outline-none p-3 text-xs sm:text-sm text-white"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={sendingBroadcast}
              className="min-h-[40px] px-5 rounded-xl bg-[#9730FF] hover:bg-[#8220E8] text-xs font-semibold text-white cursor-pointer"
            >
              {sendingBroadcast ? 'جاري البث...' : 'إرسال التنبيه الآن'}
            </button>
          </div>
        </form>
      )}

      {/* SUBTAB 1: OBSIDIAN GROUP CHAT + GLOBAL GIFs & ARABIC MEMES */}
      {activeHubTab === 'chat' && (
        <div className="flex flex-col h-[calc(100dvh-215px)] min-h-[480px] lg:h-[calc(100dvh-205px)] rounded-2xl bg-[#0D0C12] border border-white/10 overflow-hidden shadow-xl">
          {/* Compact Group Chat Header */}
          <div className="px-3.5 sm:px-4 py-2.5 border-b border-white/10 bg-[#121118] flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <RespectLogo size="sm" showText={false} />
              <div className="min-w-0">
                <h1 className="text-xs sm:text-base font-bold text-[#F5F4F9] truncate">
                  {settings.communityName} · القروب الرئيسي
                </h1>
                <p className="text-[11px] text-zinc-400 font-mono-num flex flex-wrap items-center gap-1.5">
                  <span>{groupMessages.length} رسالة</span>
                  {slowModeSec > 0 && (
                    <span className="text-amber-400">· تبطيء {slowModeSec}ث</span>
                  )}
                  {isChatLocked && <span className="text-red-400">· مقفل مؤقتاً</span>}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0 relative">
              {firebaseUser && (
                <button
                  type="button"
                  onClick={() => setMentionsOnly((v) => !v)}
                  title="إظهار الإشارات لي فقط"
                  className={`min-h-[34px] px-2.5 rounded-full border text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                    mentionsOnly
                      ? 'bg-[#9730FF] border-[#C9A8FF]/50 text-white'
                      : 'bg-[#19181F] border-white/10 text-zinc-300 hover:text-white'
                  }`}
                >
                  <AtSign className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">إشاراتي</span>
                  {mentionsCount > 0 && (
                    <span className="font-mono-num text-[10px] px-1 rounded-full bg-black/30">
                      {mentionsCount}
                    </span>
                  )}
                </button>
              )}

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowMuteMenu((v) => !v)}
                  title={isGroupMuted ? 'إشعارات القروب مكتومة' : 'كتم إشعارات القروب'}
                  aria-label="كتم إشعارات القروب"
                  className={`min-h-[34px] min-w-[34px] rounded-full border inline-flex items-center justify-center transition-colors cursor-pointer ${
                    isGroupMuted
                      ? 'bg-amber-500/20 border-amber-400/45 text-amber-300'
                      : 'bg-[#19181F] border-white/10 text-zinc-300 hover:text-white'
                  }`}
                >
                  {isGroupMuted ? <BellOff className="w-3.5 h-3.5" /> : <BellRing className="w-3.5 h-3.5" />}
                </button>
                {showMuteMenu && (
                  <div className="absolute top-10 left-0 w-44 rounded-xl bg-[#16151E] border border-white/15 p-1.5 shadow-2xl z-30 space-y-1 text-[11px]">
                    <div className="px-2 py-1 text-[10px] font-bold text-[#C9A8FF] border-b border-white/10">
                      إشعارات القروب
                    </div>
                    {[
                      { label: 'كتم ساعة واحدة', val: 1 as const },
                      { label: 'كتم 24 ساعة', val: 24 as const },
                      { label: 'كتم دائم', val: 'forever' as const },
                      ...(isGroupMuted ? [{ label: 'إلغاء الكتم', val: 0 as const }] : []),
                    ].map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => setMuteDuration(opt.val)}
                        className="w-full px-2 py-1.5 rounded-lg text-right text-zinc-200 hover:bg-white/10 cursor-pointer"
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowSearch((v) => !v)}
                aria-label="بحث متقدم في الرسائل"
                className={`min-h-[34px] min-w-[34px] rounded-full border inline-flex items-center justify-center transition-colors cursor-pointer ${
                  showSearch
                    ? 'bg-[#9730FF]/20 border-[#9730FF]/50 text-[#C084FC]'
                    : 'bg-[#19181F] border-white/10 text-zinc-300 hover:text-white'
                }`}
              >
                <Search className="w-3.5 h-3.5" />
              </button>

              {pinnedMessages.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowPinnedList((v) => !v)}
                  className={`min-h-[34px] px-2.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0 ${
                    showPinnedList
                      ? 'bg-[#9730FF]/18 border-[#9730FF]/50 text-[#9730FF]'
                      : 'bg-[#19181F] border-white/10 text-zinc-300 hover:text-white'
                  }`}
                >
                  <Pin className="w-3.5 h-3.5" />
                  <span className="font-mono-num">{pinnedMessages.length}</span>
                </button>
              )}
            </div>
          </div>

          {/* Advanced Search Bar (#17) */}
          {showSearch && (
            <div className="px-3.5 py-2 border-b border-white/10 bg-[#08080B]/80 flex flex-col sm:flex-row gap-2 shrink-0">
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ابحث بنص الرسالة أو اسم العضو..."
                className="flex-1 min-h-[36px] rounded-xl bg-[#19181F] border border-white/10 px-3 text-xs text-white focus:border-[#9730FF] focus:outline-none"
              />
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={searchDate}
                  onChange={(e) => setSearchDate(e.target.value)}
                  className="min-h-[36px] rounded-xl bg-[#19181F] border border-white/10 px-2.5 text-xs text-white"
                />
                {(searchQuery || searchDate) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSearchDate('');
                    }}
                    className="min-h-[36px] px-2.5 rounded-xl bg-white/5 text-xs text-zinc-300 hover:text-white cursor-pointer"
                  >
                    مسح
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Lockdown Notice */}
          {isChatLocked && (
            <div className="px-4 py-2 border-b border-red-500/30 bg-red-500/10 text-xs text-red-200 flex items-center gap-2 shrink-0">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>القروب مقفل مؤقتاً من الإدارة — القراءة متاحة للجميع والنشر متاح للمشرفين فقط.</span>
            </div>
          )}

          {/* Collapsible Pinned Strip */}
          {pinnedMessages.length > 0 && showPinnedList && (
            <div className="px-3.5 py-2 border-b border-white/10 bg-[#9730FF]/[0.08] space-y-1 shrink-0">
              {pinnedMessages.slice(0, 3).map((pm) => (
                <div
                  key={`pin_${pm.id}`}
                  className="flex items-center justify-between gap-2 text-xs text-zinc-200"
                >
                  <p className="truncate">
                    <Pin className="w-3 h-3 text-[#9730FF] inline ml-1" />
                    <strong className="text-white ml-1.5">{pm.authorName}:</strong>
                    {pm.text || pm.linkTitle || 'مرفق وسائط'}
                  </p>
                  {canPin && (
                    <button
                      type="button"
                      onClick={() =>
                        handleSafeAction(
                          () => togglePinGroupMessage(pm.id, true),
                          'تعذر إلغاء تثبيت الرسالة.'
                        )
                      }
                      title="إلغاء التثبيت"
                      className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-white/5 shrink-0 cursor-pointer"
                    >
                      <PinOff className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Load Older Messages */}
          {hasMoreMessages && (
            <div className="p-2 border-b border-white/10 text-center bg-[#08080B]/40 shrink-0">
              <button
                type="button"
                onClick={loadOlderMessages}
                className="min-h-[34px] inline-flex items-center gap-1.5 px-4 py-1 rounded-full bg-[#19181F] hover:bg-white/5 border border-white/10 text-xs font-semibold text-zinc-200 transition-colors cursor-pointer"
              >
                <ChevronUp className="w-3.5 h-3.5 text-[#9730FF]" />
                <span>تحميل رسائل أقدم</span>
              </button>
            </div>
          )}

          {/* Scrollable Chat Stream */}
          <div className="flex-1 p-3 sm:p-4 space-y-2.5 overflow-y-auto bg-[#08080B] relative">
            {groupLoading ? (
              <div className="space-y-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-16 rounded-2xl bg-[#121118] animate-pulse" />
                ))}
              </div>
            ) : visibleMessages.length === 0 ? (
              <div className="py-12 text-center space-y-2">
                <MessageSquare className="w-8 h-8 text-[#9730FF]/70 mx-auto" />
                <p className="text-sm font-semibold text-[#F5F4F9]">
                  {searchQuery || searchDate ? 'لا توجد رسائل مطابقة للبحث' : 'القروب جاهز لأول رسالة'}
                </p>
                <p className="text-xs text-zinc-400">
                  {searchQuery || searchDate
                    ? 'جرّب كلمات أو تاريخاً آخر.'
                    : 'ابدأ المحادثة مع مجتمع ريسبكت الآن — أو أرسل بصمة صوتية أو GIF!'}
                </p>
              </div>
            ) : (
              visibleMessages.map((msg) => {
                const isMine = firebaseUser?.uid === msg.authorId;
                const isLiked = groupLikedIds.has(msg.id);
                const safeMedia = msg.mediaUrl ? sanitizeSafeMediaUrl(msg.mediaUrl) : '';
                const safeLink = msg.linkUrl ? sanitizeSafeHttpUrl(msg.linkUrl) : '';
                const isMemeCard = safeMedia.startsWith('/memes/');
                const frameClass = msg.authorFrame ? FRAME_CLASS_MAP[msg.authorFrame] || '' : '';
                const colorClass = msg.authorColor
                  ? COLOR_CLASS_MAP[msg.authorColor] || 'text-[#F5F4F9]'
                  : 'text-[#F5F4F9]';
                const reactionEntries = Object.entries(msg.reactionCounts || {}).filter(
                  ([, count]) => count > 0
                );
                const isOfficialMsg = msg.authorRole === 'admin' || msg.authorRole === 'moderator';
                const authorMsgCount = authorMessageCounts[msg.authorId] || 0;
                const isActiveMemberBadge = !isOfficialMsg && authorMsgCount >= 5;

                return (
                  <motion.article
                    key={msg.id}
                    id={`rf-msg-${msg.id}`}
                    initial={shouldReduceMotion ? false : { opacity: 0, y: 5 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.14 }}
                    className={`rounded-2xl border p-3 sm:p-3.5 space-y-2 transition-colors ${
                      highlightedMsgId === msg.id
                        ? 'bg-[#9730FF]/20 border-[#C9A8FF]'
                        : msg.authorRole === 'admin'
                        ? 'bg-[#13121A] border-amber-500/30'
                        : msg.authorRole === 'moderator'
                        ? 'bg-[#13121A] border-[#9730FF]/35'
                        : isMine
                        ? 'bg-[#15141E] border-[#9730FF]/35'
                        : 'bg-[#121118] border-white/8'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectMember(msg.authorId)}
                        className="flex items-center gap-2 text-right group cursor-pointer min-w-0"
                      >
                        <div
                          className={`w-8 h-8 rounded-full bg-[#08080B] border border-white/15 overflow-hidden flex items-center justify-center shrink-0 ${frameClass}`}
                        >
                          {msg.authorAvatar ? (
                            <img
                              src={msg.authorAvatar}
                              alt={msg.authorName}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <User className="w-4 h-4 text-[#9730FF]" />
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-xs min-w-0">
                          <span
                            className={`font-bold group-hover:text-[#9730FF] transition-colors truncate ${colorClass}`}
                          >
                            {msg.authorName}
                          </span>
                          {msg.authorRole === 'admin' && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/12 border border-amber-500/30 text-[10px] text-amber-300 font-bold">
                              <AdminCrownSvg className="w-3 h-3" />
                              الإدارة
                            </span>
                          )}
                          {msg.authorRole === 'moderator' && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#9730FF]/15 border border-[#9730FF]/35 text-[10px] text-zinc-200 font-bold">
                              <ModShieldSvg className="w-3 h-3" />
                              مشرف
                            </span>
                          )}
                          {isActiveMemberBadge && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#7A00FF]/18 text-[#C9A8FF] border border-[#9730FF]/30 font-semibold">
                              عضو نشط
                            </span>
                          )}
                          {msg.authorFavoriteSlug && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                              ★ {msg.authorFavoriteSlug}
                            </span>
                          )}
                          <span className="font-mono-num text-[11px] text-zinc-500">
                            · {formatTime(msg)}
                          </span>
                          {msg.isEdited && (
                            <span className="text-[10px] text-zinc-500">(معدّلة)</span>
                          )}
                          {msg.optimisticPending && (
                            <span className="text-[10px] text-[#9730FF]">· جاري الإرسال...</span>
                          )}
                        </div>
                      </button>

                      <div className="flex items-center gap-0.5 shrink-0 relative">
                        {msg.isPinned && (
                          <Pin className="w-3.5 h-3.5 text-[#9730FF] ml-1" aria-label="مثبتة" />
                        )}
                        {canMuteOrBan && !isMine && !isOfficialMsg && !msg.optimisticPending && (
                          <button
                            type="button"
                            onClick={() => setModMenuMsgId((cur) => (cur === msg.id ? null : msg.id))}
                            title="كتم سريع للمشرفين"
                            className="p-1.5 rounded-lg text-zinc-500 hover:text-amber-300 hover:bg-white/5 cursor-pointer"
                          >
                            <Shield className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {isMine && !msg.optimisticPending && msg.mediaType !== 'audio' && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMsgId(msg.id);
                              setEditingDraft(msg.text || '');
                            }}
                            title="تعديل الرسالة"
                            className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-200 hover:bg-white/5 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {canPin && !msg.optimisticPending && (
                          <button
                            type="button"
                            onClick={() =>
                              handleSafeAction(
                                () => togglePinGroupMessage(msg.id, msg.isPinned),
                                'تعذر تغيير حالة التثبيت.'
                              )
                            }
                            title={msg.isPinned ? 'إلغاء التثبيت' : 'تثبيت الرسالة'}
                            className="p-1.5 rounded-lg text-zinc-500 hover:text-[#9730FF] hover:bg-white/5 cursor-pointer"
                          >
                            {msg.isPinned ? (
                              <PinOff className="w-3.5 h-3.5" />
                            ) : (
                              <Pin className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                        {canModerate && !msg.optimisticPending && (
                          <button
                            type="button"
                            onClick={() =>
                              handleSafeAction(
                                async () => {
                                  await hideGroupMessage(msg.id, true);
                                  setModNotices((prev) => [
                                    ...prev.slice(-4),
                                    { id: `mn_${Date.now()}`, text: `تمت أرشفة رسالة لـ ${msg.authorName} بواسطة الإشراف (تُحذف نهائياً بعد 7 أيام).` },
                                  ]);
                                },
                                'تعذر أرشفة الرسالة.'
                              )
                            }
                            title="أرشفة الرسالة (تُحذف نهائياً بعد أسبوع)"
                            className="p-1.5 rounded-lg text-zinc-500 hover:text-amber-400 hover:bg-white/5 cursor-pointer"
                          >
                            <EyeOff className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {(isMine || canModerate) && !msg.optimisticPending && (
                          <button
                            type="button"
                            onClick={() =>
                              handleSafeAction(
                                async () => {
                                  await deleteGroupMessage(msg.id);
                                  if (canModerate && !isMine) {
                                    setModNotices((prev) => [
                                      ...prev.slice(-4),
                                      { id: `md_${Date.now()}`, text: `تم حذف رسالة ${msg.authorName} بواسطة الإشراف.` },
                                    ]);
                                  }
                                },
                                'تعذر حذف الرسالة.'
                              )
                            }
                            title="حذف الرسالة"
                            className="p-1.5 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-white/5 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}

                        {modMenuMsgId === msg.id && (
                          <div className="absolute top-full left-0 mt-1 z-30 w-44 rounded-xl bg-[#16151E] border border-white/15 p-1.5 shadow-2xl space-y-1 text-[11px]">
                            <div className="px-2 py-1 text-[10px] font-bold text-amber-300 border-b border-white/10">
                              كتم سريع ({msg.authorName})
                            </div>
                            {[
                              { label: 'كتم 15 دقيقة (سبام)', hours: 0.25 },
                              { label: 'كتم ساعة واحدة', hours: 1 },
                              { label: 'كتم 24 ساعة', hours: 24 },
                            ].map((preset) => (
                              <button
                                key={preset.label}
                                type="button"
                                onClick={async () => {
                                  setModMenuMsgId(null);
                                  await handleSafeAction(
                                    () => moderateMemberMute(msg.authorId, msg.authorName, preset.hours),
                                    'تعذر كتم العضو.'
                                  );
                                  setFeedbackSuccess(`تم ${preset.label} للعضو ${msg.authorName}.`);
                                }}
                                className="w-full px-2 py-1.5 rounded-lg text-right text-zinc-200 hover:bg-white/10 cursor-pointer"
                              >
                                {preset.label}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {msg.replyToId && (
                      <button
                        type="button"
                        onClick={() => {
                          const target = document.getElementById(`rf-msg-${msg.replyToId}`);
                          if (target) {
                            const scrollBox = target.closest('.overflow-y-auto') as HTMLElement | null;
                            if (scrollBox) {
                              const offsetTop =
                                target.offsetTop - scrollBox.clientHeight / 2 + target.clientHeight / 2;
                              scrollBox.scrollTo({ top: Math.max(0, offsetTop), behavior: 'smooth' });
                            }
                            setHighlightedMsgId(msg.replyToId || null);
                            window.setTimeout(() => setHighlightedMsgId(null), 1600);
                          }
                        }}
                        className="w-full text-start rounded-xl bg-[#08080B]/70 hover:bg-[#9730FF]/12 border border-white/10 px-3 py-1.5 text-xs space-y-0.5 transition-colors cursor-pointer"
                      >
                        <div className="text-[#9730FF] font-semibold">رد على {msg.replyToAuthor}</div>
                        <p className="text-zinc-400 line-clamp-1">{msg.replyToPreview}</p>
                      </button>
                    )}

                    {/* Inline Edit Form (#20) */}
                    {editingMsgId === msg.id ? (
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={editingDraft}
                          maxLength={SCHEMA_LIMITS.GROUP_MSG_MAX}
                          onChange={(e) => setEditingDraft(e.target.value)}
                          className="flex-1 min-h-[38px] rounded-xl bg-[#08080B] border border-[#9730FF] px-3 text-xs text-white focus:outline-none"
                        />
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={savingEdit}
                            onClick={() => handleSaveEdit(msg.id)}
                            className="min-h-[36px] px-3 rounded-xl bg-[#9730FF] text-xs font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>حفظ</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingMsgId(null)}
                            className="min-h-[36px] px-3 rounded-xl bg-[#08080B] text-xs text-zinc-400 hover:text-white cursor-pointer"
                          >
                            إلغاء
                          </button>
                        </div>
                      </div>
                    ) : (
                      msg.text && (
                        <p className="text-sm text-[#F5F4F9] leading-relaxed whitespace-pre-wrap break-words">
                          {renderTextWithMentions(msg.text)}
                        </p>
                      )
                    )}

                    {/* Voice Note (#11) */}
                    {safeMedia && msg.mediaType === 'audio' && (
                      <Suspense fallback={<div className="text-xs text-zinc-400">تحميل الصوت...</div>}>
                        <VoiceNotePlayer src={safeMedia} durationSec={msg.audioDurationSec} />
                      </Suspense>
                    )}

                    {safeMedia && msg.mediaType === 'image' && (
                      <div
                        className={`rounded-xl overflow-hidden border border-white/10 ${
                          isMemeCard ? 'max-w-[230px] bg-[#08080B]' : 'max-w-md bg-black/40'
                        }`}
                      >
                        <img
                          src={safeMedia}
                          alt={msg.linkTitle || 'مرفق صورة'}
                          loading="lazy"
                          className="w-full max-h-64 object-contain"
                        />
                        {isMemeCard && msg.linkTitle && (
                          <div className="px-2.5 py-1.5 text-[11px] font-semibold text-zinc-200 border-t border-white/10">
                            {msg.linkTitle}
                          </div>
                        )}
                      </div>
                    )}

                    {safeMedia && msg.mediaType === 'video' && (
                      <div className="rounded-xl overflow-hidden border border-white/10 max-w-md bg-black">
                        {dataSaver && !revealedVideoIds[msg.id] ? (
                          <button
                            type="button"
                            onClick={() =>
                              setRevealedVideoIds((prev) => ({ ...prev, [msg.id]: true }))
                            }
                            className="w-full py-6 text-xs font-semibold text-[#C084FC] hover:bg-white/5 cursor-pointer"
                          >
                            اضغط لتشغيل الفيديو (وضع توفير البيانات مفعّل)
                          </button>
                        ) : (
                          <video
                            src={safeMedia}
                            controls
                            preload="metadata"
                            className="w-full max-h-64"
                          />
                        )}
                      </div>
                    )}

                    {safeLink && (
                      <a
                        href={safeLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between gap-3 rounded-xl bg-[#08080B] hover:bg-white/5 border border-white/10 px-3.5 py-2.5 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#50A6FF] truncate">
                            {msg.linkTitle || 'رابط خارجي'}
                          </div>
                          <div className="text-[11px] text-zinc-500 truncate font-mono-num" dir="ltr">
                            {safeLink}
                          </div>
                        </div>
                        <ExternalLink className="w-4 h-4 text-[#50A6FF] shrink-0" />
                      </a>
                    )}

                    {/* Global Emoji Reactions Row (#13) */}
                    {reactionEntries.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        {reactionEntries.map(([emoji, count]) => {
                          const reacted = myReactionKeys.has(`${msg.id}::${emoji}`);
                          return (
                            <button
                              key={emoji}
                              type="button"
                              onClick={() =>
                                isVerified
                                  ? handleSafeAction(
                                      () => toggleGroupReaction(msg.id, emoji),
                                      'تعذر تحديث التفاعل.'
                                    )
                                  : onOpenAuth()
                              }
                              className={`min-h-[28px] px-2 rounded-full border text-xs inline-flex items-center gap-1 cursor-pointer transition-colors ${
                                reacted
                                  ? 'bg-[#9730FF]/25 border-[#9730FF] text-white'
                                  : 'bg-[#08080B] border-white/10 text-zinc-300 hover:border-white/25'
                              }`}
                            >
                              <span>{emoji}</span>
                              <span className="font-mono-num text-[11px]">{count}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            isVerified
                              ? handleSafeAction(
                                  () => toggleGroupLike(msg.id),
                                  'تعذر التفاعل مع الرسالة.'
                                )
                              : onOpenAuth()
                          }
                          className={`min-h-[34px] px-2.5 rounded-full inline-flex items-center gap-1.5 text-xs transition-all duration-150 active:scale-90 cursor-pointer ${
                            isLiked
                              ? 'text-[#9730FF] bg-[#9730FF]/15 font-semibold'
                              : 'text-zinc-400 hover:text-white hover:bg-white/5'
                          }`}
                        >
                          <Heart className={`w-3.5 h-3.5 ${isLiked ? 'fill-current scale-110' : ''} transition-transform duration-150`} />
                          <span className="font-mono-num">{msg.likesCount}</span>
                        </button>

                        {!msg.optimisticPending && (
                          <button
                            type="button"
                            onClick={() => {
                              if (!isVerified) {
                                onOpenAuth();
                                return;
                              }
                              setReactionTargetId((prev) => (prev === msg.id ? null : msg.id));
                            }}
                            title="تفاعل برموز العالم"
                            className="min-h-[34px] px-2.5 rounded-full inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-zinc-100 hover:bg-white/5 transition-all duration-150 active:scale-90 cursor-pointer"
                          >
                            <SmilePlus className="w-3.5 h-3.5" />
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            if (!isVerified) {
                              onOpenAuth();
                              return;
                            }
                            setReplyTo({
                              id: msg.id,
                              authorName: msg.authorName,
                              preview: (msg.text || msg.linkTitle || 'مرفق وسائط').slice(0, 120),
                            });
                          }}
                          className="min-h-[34px] px-2.5 rounded-full inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
                        >
                          <Reply className="w-3.5 h-3.5" />
                          <span>رد</span>
                        </button>
                      </div>

                      {!isMine && !msg.optimisticPending && (
                        <button
                          type="button"
                          onClick={() => {
                            if (!isVerified) {
                              onOpenAuth();
                              return;
                            }
                            setReportingMsg(msg);
                          }}
                          className="min-h-[34px] px-2 rounded-full inline-flex items-center gap-1 text-[11px] text-zinc-500 hover:text-zinc-200 hover:bg-white/5 transition-colors cursor-pointer"
                        >
                          <Flag className="w-3 h-3" />
                          <span>إبلاغ</span>
                        </button>
                      )}
                    </div>
                  </motion.article>
                );
              })
            )}
            {modNotices.map((n) => (
              <div
                key={n.id}
                className="text-center text-[11px] text-zinc-400 bg-white/[0.03] border border-white/8 rounded-xl py-1.5 px-3"
              >
                {n.text}
              </div>
            ))}
          </div>

          {/* Global Emoji Picker Modal (#13) */}
          {reactionTargetId && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
              onClick={() => setReactionTargetId(null)}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="rounded-2xl overflow-hidden border border-[#9730FF]/50 shadow-2xl bg-[#19181F]"
              >
                <div className="px-3 py-2 flex items-center justify-between border-b border-white/10 text-xs text-zinc-300">
                  <span>اختر أي رياكشن عالمي</span>
                  <button
                    type="button"
                    onClick={() => setReactionTargetId(null)}
                    className="text-zinc-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <Suspense
                  fallback={
                    <div className="w-[320px] h-[360px] flex items-center justify-center text-xs text-zinc-400">
                      <Loader2 className="w-5 h-5 animate-spin text-[#9730FF]" />
                    </div>
                  }
                >
                  <EmojiPicker
                    theme={'dark' as never}
                    width={320}
                    height={380}
                    searchPlaceHolder="ابحث عن إيموجي..."
                    onEmojiClick={(data) => {
                      const targetId = reactionTargetId;
                      setReactionTargetId(null);
                      if (targetId) {
                        handleSafeAction(
                          () => toggleGroupReaction(targetId, data.emoji),
                          'تعذر إضافة الرياكشن.'
                        );
                      }
                    }}
                  />
                </Suspense>
              </div>
            </div>
          )}

          {/* Failed Voice Note Retry Bar (#34) */}
          {failedVoiceDraft && (
            <div className="px-4 py-2 border-t border-amber-500/35 bg-amber-950/35 shrink-0 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-200">
              <span className="truncate">
                تعذر إرسال البصمة ({failedVoiceDraft.durationSec} ث) — لم يتم حذف التسجيل!
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={uploadingMedia}
                  onClick={handleRetryFailedVoice}
                  className="min-h-[30px] px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-[#0B0B0F] font-bold text-[11px] cursor-pointer disabled:opacity-50"
                >
                  {uploadingMedia ? 'جاري الإرسال...' : 'إعادة إرسال البصمة'}
                </button>
                <button
                  type="button"
                  onClick={() => setFailedVoiceDraft(null)}
                  className="text-amber-200/70 hover:text-white p-1 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Feedback Banner */}
          {(feedbackError || feedbackSuccess) && (
            <div className="px-4 py-2 border-t border-white/10 bg-[#08080B] shrink-0">
              {feedbackError && (
                <div className="text-xs text-red-400 flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <span>{feedbackError}</span>
                </div>
              )}
              {feedbackSuccess && <div className="text-xs text-emerald-400">{feedbackSuccess}</div>}
            </div>
          )}

          {/* Twitter-Style Searchable Global + Arabic GIF & Memes Drawer (#18, #89) */}
          {showMemesDrawer && (
            <div className="border-t border-white/10 bg-[#0D0C12] p-3 space-y-2.5 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {(
                    [
                      { id: 'gifs', label: 'GIFs العالم وتويتر' },
                      { id: 'all', label: 'ميمز عربية' },
                      { id: 'respect', label: 'ريسبكت' },
                      { id: 'hype', label: 'حماس' },
                      { id: 'laugh', label: 'ضحك' },
                      { id: 'community', label: `الأعضاء (${communityMemes.length})` },
                    ] as const
                  ).map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setMemeFilter(cat.id)}
                      className={`min-h-[30px] px-2.5 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                        memeFilter === cat.id
                          ? 'bg-[#9730FF] text-white'
                          : 'bg-[#15141D] text-zinc-300 hover:text-white border border-white/10'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {isVerified && (
                    <button
                      type="button"
                      onClick={() => setShowMemeSubmitForm((v) => !v)}
                      className="min-h-[30px] px-2.5 rounded-full bg-[#15141D] border border-white/10 text-zinc-200 hover:border-[#9730FF]/50 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3 text-[#9730FF]" />
                      <span>اقتراح ميم</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowMemesDrawer(false)}
                    aria-label="إغلاق الميمزات"
                    className="text-zinc-400 hover:text-white p-1 shrink-0 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {memeFilter === 'gifs' && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <div className="relative flex-1 min-w-[180px]">
                      <Search className="w-3.5 h-3.5 text-zinc-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="search"
                        value={gifQuery}
                        onChange={(e) => setGifQuery(e.target.value)}
                        placeholder="ابحث بالعربي أو الإنجليزي عن GIF (ضحك، صدمة، gg، respect)..."
                        className="w-full min-h-[36px] rounded-xl bg-[#13121A] border border-white/10 focus:border-[#9730FF]/70 focus:outline-none pr-8 pl-3 text-xs text-white placeholder:text-zinc-500"
                      />
                    </div>
                    {['ضحك', 'صدمة', 'حماس', 'تصفيق', 'gg', 'respect'].map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        onClick={() => setGifQuery(chip)}
                        className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                          gifQuery === chip
                            ? 'bg-[#9730FF]/20 border-[#9730FF] text-white'
                            : 'bg-[#13121A] border-white/10 text-zinc-300 hover:text-white'
                        }`}
                      >
                        {chip}
                      </button>
                    ))}
                  </div>

                  {gifLoading ? (
                    <div className="h-36 flex items-center justify-center text-xs text-zinc-400 gap-2">
                      <Loader2 className="w-4 h-4 animate-spin text-[#9730FF]" />
                      <span>جاري البحث عن GIFs...</span>
                    </div>
                  ) : gifItems.length === 0 ? (
                    <div className="h-28 flex items-center justify-center text-xs text-zinc-500">
                      لا توجد نتائج مطابقة — جرّب كلمة أخرى.
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2 max-h-48 overflow-y-auto">
                      {gifItems.map((gif) => (
                        <button
                          key={gif.id}
                          type="button"
                          disabled={sending}
                          onClick={() => handleSendMeme(gif.mediaUrl, gif.title)}
                          title={gif.title}
                          className="group relative rounded-xl overflow-hidden bg-[#13121A] border border-white/10 hover:border-[#9730FF] h-20 cursor-pointer"
                        >
                          <img
                            src={gif.previewUrl || gif.mediaUrl}
                            alt={gif.title}
                            loading="lazy"
                            className="w-full h-full object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {showMemeSubmitForm && (
                <form
                  onSubmit={handleSubmitCommunityMeme}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'copy';
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const dropped = e.dataTransfer.files?.[0];
                    if (!dropped) return;
                    const synthetic = {
                      target: { files: [dropped], value: '' },
                    } as unknown as React.ChangeEvent<HTMLInputElement>;
                    void handleMemeFileUpload(synthetic);
                  }}
                  className="rounded-xl bg-[#13121A] border border-dashed border-[#9730FF]/35 p-2.5 space-y-2"
                >
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={40}
                      value={newMemeLabel}
                      onChange={(e) => setNewMemeLabel(e.target.value)}
                      placeholder="اسم أو تعليق الميم..."
                      className="flex-1 min-h-[36px] rounded-lg bg-[#08080B] border border-white/10 px-2.5 text-xs text-white"
                    />
                    <input
                      ref={memeFileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      onChange={handleMemeFileUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={submittingMeme}
                      onClick={() => memeFileInputRef.current?.click()}
                      className="min-h-[36px] px-3 rounded-lg bg-[#08080B] border border-white/15 text-xs text-zinc-200 cursor-pointer"
                    >
                      {newMemeUrl ? 'تم رفع الصورة ✓' : 'رفع صورة الميم'}
                    </button>
                    <button
                      type="submit"
                      disabled={submittingMeme || !newMemeUrl || !newMemeLabel.trim()}
                      className="min-h-[36px] px-3 rounded-lg bg-[#9730FF] disabled:opacity-40 text-xs font-semibold text-white cursor-pointer"
                    >
                      إرسال للمراجعة
                    </button>
                  </div>
                </form>
              )}

              {memeFilter !== 'gifs' && (
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-48 overflow-y-auto">
                  {filteredMemes.map((meme) => (
                    <button
                      key={meme.id}
                      type="button"
                      disabled={sending}
                      onClick={() => handleSendMeme(meme.imageUrl, meme.caption)}
                      className="group rounded-xl bg-[#13121A] hover:bg-[#191822] border border-white/10 hover:border-[#9730FF] p-1.5 text-center transition-colors cursor-pointer space-y-1"
                    >
                      <img
                        src={meme.imageUrl}
                        alt={meme.label}
                        className="w-full h-14 object-contain rounded-lg bg-[#08080B]"
                      />
                      <div className="text-[10px] font-semibold text-zinc-200 truncate">
                        {meme.label}
                      </div>
                    </button>
                  ))}
                  {(memeFilter === 'all' || memeFilter === 'community') &&
                    communityMemes.map((cm) => (
                      <button
                        key={cm.id}
                        type="button"
                        disabled={sending}
                        onClick={() => handleSendMeme(cm.imageUrl, cm.label)}
                        className="group rounded-xl bg-[#13121A] hover:bg-[#191822] border border-white/10 hover:border-[#9730FF] p-1.5 text-center transition-colors cursor-pointer space-y-1"
                      >
                        <img
                          src={cm.imageUrl}
                          alt={cm.label}
                          className="w-full h-14 object-contain rounded-lg bg-[#08080B]"
                        />
                        <div className="text-[10px] font-semibold text-zinc-200 truncate">
                          {cm.label}
                        </div>
                      </button>
                    ))}
                </div>
              )}
            </div>
          )}

          {/* Soundboard Popover (#88) */}
          {showSoundboard && (
            <div className="border-t border-[#9730FF]/30 bg-[#08080B] px-3 py-2.5 shrink-0">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-bold text-[#C084FC] inline-flex items-center gap-1">
                  <Volume2 className="w-3.5 h-3.5" />
                  مؤثرات صوتية فورية (محلية)
                </span>
                <button
                  type="button"
                  onClick={() => setShowSoundboard(false)}
                  className="text-zinc-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {SOUNDBOARD_ITEMS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => playSoundboardEffect(item.id)}
                    className="min-h-[32px] px-3 rounded-xl bg-[#19181F] hover:bg-[#9730FF]/25 border border-white/10 text-xs text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>{item.emoji}</span>
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Recessed Sleek Obsidian Composer (Fixes garish pink/lavender box) */}
          <div className="p-2.5 sm:p-3 border-t border-white/10 bg-[#0A090F] space-y-2 shrink-0 relative">
            {/* @Mention Autocomplete Floating Popover (#12) */}
            {filteredMentions.length > 0 && (
              <div className="absolute bottom-full right-3 left-3 sm:left-auto sm:w-72 mb-1.5 rounded-xl bg-[#13121A] border border-white/15 shadow-2xl overflow-hidden z-20">
                <div className="px-3 py-1.5 text-[10px] text-zinc-400 border-b border-white/10 flex items-center gap-1">
                  <AtSign className="w-3 h-3 text-[#9730FF]" />
                  <span>إشارة إلى عضو</span>
                </div>
                {filteredMentions.map((u) => (
                  <button
                    key={u.uid}
                    type="button"
                    onClick={() => applyMention(u.handle)}
                    className="w-full px-3 py-2 text-right hover:bg-white/5 flex items-center justify-between gap-2 text-xs cursor-pointer"
                  >
                    <span className="font-semibold text-white truncate">{u.displayName}</span>
                    <span className="font-mono-num text-[#9730FF]" dir="ltr">
                      @{u.handle}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {!isVerified ? (
              <button
                type="button"
                onClick={onOpenAuth}
                className="w-full min-h-[44px] rounded-xl bg-[#9730FF] hover:bg-[#8220E8] text-xs sm:text-sm font-semibold text-white transition-colors cursor-pointer"
              >
                سجّل الدخول وأكّد حسابك للمشاركة في القروب
              </button>
            ) : isBanned || isMuted ? (
              <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-3 text-xs text-red-300 text-center">
                {isBanned
                  ? 'حسابك محظور من الكتابة في القروب الرئيسي.'
                  : 'حسابك مكتوم مؤقتاً حالياً ولا يمكنك إرسال رسائل حتى انتهاء المدة.'}
              </div>
            ) : isChatLocked && !isStaff ? (
              <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3 text-xs text-amber-300 text-center">
                القروب مغلق مؤقتاً من الإدارة حالياً.
              </div>
            ) : (
              <form onSubmit={handleSend} className="space-y-2">
                {replyTo && (
                  <div className="rounded-xl bg-[#13121A] border border-white/12 px-3 py-1.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0 truncate">
                      <span className="text-[#9730FF] font-semibold ml-1.5">رد على {replyTo.authorName}:</span>
                      <span className="text-zinc-400">{replyTo.preview}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReplyTo(null)}
                      className="text-zinc-400 hover:text-white cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {/* Rich Media Preview (#86) */}
                {(mediaFileUrl || attachedLinkUrl) && (
                  <div className="flex flex-wrap items-center gap-2">
                    {mediaFileUrl && (
                      <div className="inline-flex items-center gap-2 rounded-xl bg-[#13121A] border border-white/10 p-1.5 text-xs text-zinc-200">
                        {mediaType === 'video' ? (
                          <video src={mediaFileUrl} className="w-12 h-10 rounded-lg object-cover bg-black" />
                        ) : (
                          <img src={mediaFileUrl} alt="معاينة" className="w-12 h-10 rounded-lg object-cover" />
                        )}
                        <span>{mediaType === 'video' ? 'فيديو جاهز' : 'صورة / GIF جاهز'}</span>
                        <button
                          type="button"
                          onClick={() => {
                            setMediaFileUrl('');
                            setMediaType('none');
                          }}
                          className="text-zinc-400 hover:text-red-400 p-1 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                    {attachedLinkUrl && (
                      <div className="inline-flex items-center gap-2 rounded-xl bg-[#13121A] border border-white/10 px-3 py-1.5 text-xs text-[#50A6FF]">
                        <span className="max-w-[180px] truncate">{attachedLinkTitle || attachedLinkUrl}</span>
                        <button
                          type="button"
                          onClick={() => {
                            setAttachedLinkUrl('');
                            setAttachedLinkTitle('');
                          }}
                          className="text-zinc-400 hover:text-red-400 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {showLinkInput && (
                  <div className="flex gap-2">
                    <input
                      type="url"
                      dir="ltr"
                      value={linkUrlInput}
                      onChange={(e) => setLinkUrlInput(e.target.value)}
                      placeholder="https://kick.com/..."
                      className="flex-1 min-h-[38px] rounded-xl bg-[#13121A] border border-white/12 focus:border-[#9730FF]/70 focus:outline-none px-3 text-xs text-white text-left"
                    />
                    <button
                      type="button"
                      disabled={fetchingLink || !linkUrlInput.trim()}
                      onClick={handleAttachLink}
                      className="min-h-[38px] px-3.5 rounded-xl bg-[#13121A] border border-white/15 hover:border-[#50A6FF]/50 text-[#50A6FF] text-xs font-semibold cursor-pointer disabled:opacity-40"
                    >
                      {fetchingLink ? 'جاري الفحص...' : 'إرفاق'}
                    </button>
                  </div>
                )}

                {isRecordingVoice ? (
                  <div className="flex items-center justify-between gap-2 rounded-2xl bg-red-500/15 border border-red-500/40 px-3.5 py-2.5">
                    <div className="flex items-center gap-2 text-xs text-red-200 font-semibold min-w-0">
                      <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse shrink-0" />
                      <span className="truncate">جاري التسجيل... ({voiceSeconds} / 25 ث)</span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={cancelVoiceRecording}
                        aria-label="إلغاء التسجيل"
                        className="min-h-[36px] px-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-zinc-200 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>إلغاء</span>
                      </button>
                      <button
                        type="button"
                        onClick={stopVoiceRecording}
                        className="min-h-[36px] px-3.5 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Square className="w-3 h-3 fill-current" />
                        <span>إرسال</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'copy';
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const dropped = e.dataTransfer.files?.[0];
                      if (!dropped) return;
                      const synthetic = {
                        target: { files: [dropped], value: '' },
                      } as unknown as React.ChangeEvent<HTMLInputElement>;
                      void handleFileChange(synthetic);
                    }}
                    onPaste={(e) => {
                      const items = e.clipboardData?.items;
                      if (!items) return;
                      for (let i = 0; i < items.length; i += 1) {
                        if (items[i].kind === 'file' && items[i].type.startsWith('image/')) {
                          const file = items[i].getAsFile();
                          if (file) {
                            e.preventDefault();
                            const synthetic = {
                              target: { files: [file], value: '' },
                            } as unknown as React.ChangeEvent<HTMLInputElement>;
                            void handleFileChange(synthetic);
                            break;
                          }
                        }
                      }
                    }}
                    className="flex items-end gap-1.5 rounded-2xl bg-[#13121A] border border-white/12 focus-within:border-[#9730FF]/70 px-2 py-1.5 transition-colors"
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm"
                      onChange={handleFileChange}
                      className="hidden"
                    />

                    <div className="flex items-center gap-0.5 shrink-0 pb-0.5">
                      <button
                        type="button"
                        onClick={() => setShowMemesDrawer((v) => !v)}
                        title="GIFs وميمزات"
                        className={`w-8 h-8 rounded-xl inline-flex items-center justify-center transition-colors cursor-pointer ${
                          showMemesDrawer
                            ? 'bg-[#9730FF]/20 text-[#9730FF]'
                            : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/5'
                        }`}
                      >
                        <Smile className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        disabled={uploadingMedia}
                        onClick={() => fileInputRef.current?.click()}
                        title="رفع صورة أو GIF أو فيديو"
                        className="w-8 h-8 rounded-xl text-zinc-400 hover:text-zinc-100 hover:bg-white/5 inline-flex items-center justify-center transition-colors cursor-pointer"
                      >
                        {uploadingMedia ? (
                          <Loader2 className="w-4 h-4 animate-spin text-[#9730FF]" />
                        ) : (
                          <ImagePlus className="w-4 h-4" />
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={uploadingMedia}
                        onClick={startVoiceRecording}
                        title="تسجيل بصمة صوتية (حتى 25 ثانية)"
                        className="w-8 h-8 rounded-xl text-zinc-400 hover:text-zinc-100 hover:bg-white/5 inline-flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Mic className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowSoundboard((v) => !v)}
                        title="لوحة المؤثرات الصوتية"
                        className={`inline-flex w-8 h-8 rounded-xl items-center justify-center transition-colors cursor-pointer ${
                          showSoundboard
                            ? 'bg-[#9730FF]/20 text-[#9730FF]'
                            : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/5'
                        }`}
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowLinkInput((v) => !v)}
                        title="إرفاق رابط"
                        className={`w-8 h-8 rounded-xl inline-flex items-center justify-center transition-colors cursor-pointer ${
                          showLinkInput
                            ? 'bg-[#9730FF]/20 text-[#9730FF]'
                            : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/5'
                        }`}
                      >
                        <Link2 className="w-4 h-4" />
                      </button>
                      {!embedded && (
                        <button
                          type="button"
                          onClick={() => setActiveHubTab('polls')}
                          title="إنشاء تصويت سريع"
                          className="w-8 h-8 rounded-xl text-zinc-400 hover:text-[#C9A8FF] hover:bg-white/5 inline-flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <BarChart3 className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    <textarea
                      rows={1}
                      maxLength={SCHEMA_LIMITS.GROUP_MSG_MAX}
                      value={text}
                      onChange={(e) => handleTextChange(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          if (!sending && slowCooldownSec === 0 && (text.trim() || mediaFileUrl || attachedLinkUrl)) {
                            handleSend(e);
                          }
                        }
                      }}
                      placeholder="اكتب رسالة أو @للإشارة..."
                      className="flex-1 min-w-0 min-h-[36px] max-h-28 bg-transparent px-1.5 py-1.5 text-sm text-[#F5F4F9] placeholder:text-zinc-500 focus:outline-none resize-none"
                    />

                    <button
                      type="submit"
                      disabled={sending || uploadingMedia || slowCooldownSec > 0 || (!text.trim() && !mediaFileUrl && !attachedLinkUrl)}
                      aria-label="إرسال"
                      className="min-w-[36px] h-9 px-2 rounded-xl bg-[#9730FF] hover:bg-[#8220E8] active:scale-95 disabled:opacity-35 text-white inline-flex items-center justify-center transition-all cursor-pointer shrink-0 font-mono-num text-xs font-bold"
                    >
                      {sending ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : slowCooldownSec > 0 ? (
                        `${slowCooldownSec}s`
                      ) : (
                        <Send className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                )}
              </form>
            )}
          </div>
        </div>
      )}

      {/* SUBTAB 2: POLLS */}
      {activeHubTab === 'polls' && (
        <PollsSection onOpenAuth={onOpenAuth} onSelectMember={onSelectMember} />
      )}

      {/* SUBTAB 3: Q&A WITH EXPANDABLE REPLIES */}
      {activeHubTab === 'qa' && (
        <QASection
          onOpenAuth={onOpenAuth}
          onSelectMember={onSelectMember}
          deepLinkQuestionId={deepLinkQuestionId}
        />
      )}

      {/* SUBTAB 4: TOP FANS 2H LEADERBOARD */}
      {activeHubTab === 'topfans' && <TopFansSection onSelectMember={onSelectMember} />}

      {/* Report Modal */}
      {reportingMsg && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          onClick={() => setReportingMsg(null)}
        >
          <form
            onSubmit={handleReportSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-[#19181F] border border-white/10 p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#F5F4F9]">إبلاغ عن رسالة في القروب</h3>
              <button
                type="button"
                onClick={() => setReportingMsg(null)}
                className="text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-zinc-400 line-clamp-2 rounded-xl bg-[#08080B] p-3 border border-white/10">
              {reportingMsg.text || reportingMsg.linkTitle || 'مرفق وسائط'}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {['إزعاج / سبام', 'إساءة أو تنمر', 'محتوى مخالف', 'رابط مشبوه'].map((reason) => (
                <button
                  key={reason}
                  type="button"
                  onClick={() => setReportReason(reason)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer transition-colors ${
                    reportReason === reason
                      ? 'bg-[#9730FF]/25 border-[#9730FF] text-white'
                      : 'bg-[#08080B] border-white/10 text-zinc-300 hover:border-white/25'
                  }`}
                >
                  {reason}
                </button>
              ))}
            </div>
            <textarea
              required
              minLength={3}
              maxLength={SCHEMA_LIMITS.REPORT_REASON_MAX}
              rows={3}
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="وضّح سبب البلاغ..."
              className="w-full rounded-xl bg-[#08080B] border border-white/10 focus:border-[#9730FF] focus:outline-none p-3 text-sm text-white"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReportingMsg(null)}
                className="min-h-[40px] px-4 rounded-xl text-xs text-zinc-400 hover:text-white cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={submittingReport}
                className="min-h-[40px] px-5 rounded-xl bg-[#9730FF] hover:bg-[#8220E8] text-xs font-semibold text-white cursor-pointer"
              >
                {submittingReport ? 'جاري الإرسال...' : 'إرسال البلاغ'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Mods & Admins Only 7-Day Archived Messages Modal (#35) */}
      {canModerate && (
        <ArchivedMessagesModal
          open={archiveOpen}
          onClose={() => setArchiveOpen(false)}
        />
      )}
    </section>
  );
};
