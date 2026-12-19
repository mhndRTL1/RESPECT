export interface ShopItem {
  id: string;
  name: string;
  kind: 'frame' | 'color';
  cost: number;
  previewClass: string;
  description: string;
}

export const RESPECT_SHOP_ITEMS: ShopItem[] = [
  {
    id: 'frame_neon_purple',
    name: 'إطار نيون بنفسجي',
    kind: 'frame',
    cost: 60,
    previewClass: 'ring-2 ring-[#9730FF] shadow-[0_0_16px_rgba(151,48,255,0.65)]',
    description: 'توهج ريسبكت البنفسجي حول صورتك',
  },
  {
    id: 'frame_cyber_cyan',
    name: 'إطار سايبر أزرق',
    kind: 'frame',
    cost: 120,
    previewClass: 'ring-2 ring-cyan-400 shadow-[0_0_16px_rgba(34,211,238,0.6)]',
    description: 'إطار سماوي لامع للبثوث',
  },
  {
    id: 'frame_royal_gold',
    name: 'إطار التاج الذهبي',
    kind: 'frame',
    cost: 220,
    previewClass: 'ring-2 ring-amber-400 shadow-[0_0_18px_rgba(251,191,36,0.65)]',
    description: 'إطار ملكي لأبرز أعضاء Respect',
  },
  {
    id: 'color_violet',
    name: 'اسم بلون بنفسجي نيون',
    kind: 'color',
    cost: 50,
    previewClass: 'text-[#C084FC]',
    description: 'يميز اسمك في القروب والردود',
  },
  {
    id: 'color_emerald',
    name: 'اسم بلون KICK الأخضر',
    kind: 'color',
    cost: 90,
    previewClass: 'text-emerald-400',
    description: 'لون متابعين وبثوث KICK',
  },
  {
    id: 'color_gold',
    name: 'اسم بلون ذهبي فاخر',
    kind: 'color',
    cost: 180,
    previewClass: 'text-amber-300',
    description: 'بريق ذهبي لاسمك داخل المجتمع',
  },
];

export const FRAME_CLASS_MAP: Record<string, string> = Object.fromEntries(
  RESPECT_SHOP_ITEMS.filter((i) => i.kind === 'frame').map((i) => [i.id, i.previewClass])
);

export const COLOR_CLASS_MAP: Record<string, string> = Object.fromEntries(
  RESPECT_SHOP_ITEMS.filter((i) => i.kind === 'color').map((i) => [i.id, i.previewClass])
);

export interface BadgeDef {
  id: string;
  label: string;
  emoji: string;
  description: string;
}

export const ACHIEVEMENT_BADGES: BadgeDef[] = [
  { id: 'first_msg', label: 'أول رسالة', emoji: '💬', description: 'أرسلت أول رسالة في القروب' },
  { id: 'poll_voter', label: 'صاحب رأي', emoji: '🗳️', description: 'شاركت في تصويت مجتمعي' },
  { id: 'qa_helper', label: 'مساعد ريسبكت', emoji: '💡', description: 'ساهمت في سؤال أو إجابة' },
  { id: 'streak_7', label: 'حضور 7 أيام', emoji: '🔥', description: 'سجلت دخولك يومياً 7 أيام متتالية' },
  { id: 'kick_supporter', label: 'داعم البثوث', emoji: '📺', description: 'اشتركت في إشعارات 3 ستريمرز على الأقل' },
  { id: 'clip_sharer', label: 'ناشر لقطات', emoji: '🎬', description: 'شاركت لقطة مميزة في المجتمع' },
  { id: 'respect_ambassador', label: 'سفير ريسبكت', emoji: '🤝', description: 'دعوت أصدقاء للانضمام لمجتمع ريسبكت' },
  { id: 'riddle_master', label: 'عبقري الألغاز', emoji: '🧩', description: 'فزت بلعبة أو لغز مجتمع يومي' },
];

export interface DailyQuestDef {
  id: string;
  title: string;
  rewardXp: number;
  rewardPoints: number;
}

export const DAILY_QUESTS: DailyQuestDef[] = [
  { id: 'daily_checkin', title: 'تسجيل الحضور اليومي', rewardXp: 25, rewardPoints: 20 },
  { id: 'daily_chat', title: 'إرسال رسالة في القروب الرئيسي', rewardXp: 20, rewardPoints: 15 },
  { id: 'daily_vote_or_like', title: 'التفاعل أو التصويت في المجتمع', rewardXp: 20, rewardPoints: 15 },
];

export const BANNER_PRESETS = [
  { id: 'none', label: 'افتراضي (أسود وبنفسجي)', css: 'linear-gradient(135deg, #240D47 0%, #120F1D 55%, #08080B 100%)' },
  { id: 'respect_neon', label: 'نيون ريسبكت', css: 'linear-gradient(135deg, #9730FF 0%, #3B0764 55%, #08080B 100%)' },
  { id: 'kick_night', label: 'ليلة KICK', css: 'linear-gradient(135deg, #065F46 0%, #1E1B4B 60%, #08080B 100%)' },
  { id: 'cyber_grid', label: 'تدرج سايبر', css: 'linear-gradient(135deg, #1D4ED8 0%, #6D28D9 50%, #09090B 100%)' },
];
