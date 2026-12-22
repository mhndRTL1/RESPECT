export interface ArabicMemeItem {
  id: string;
  label: string;
  caption: string;
  category: 'respect' | 'laugh' | 'hype' | 'stream';
  imageUrl: string;
}

export const ARABIC_MEMES: ArabicMemeItem[] = [
  {
    id: 'respect',
    label: 'ريسبكت من القلب',
    caption: 'ريسبكت من القلب 💜',
    category: 'respect',
    imageUrl: '/memes/respect.svg',
  },
  {
    id: 'kafu',
    label: 'كفو والله',
    caption: 'كفو والله يا وحش 🔥',
    category: 'hype',
    imageUrl: '/memes/kafu.svg',
  },
  {
    id: 'wallah_hilwa',
    label: 'والله حلوة',
    caption: 'والله حلوة 😂',
    category: 'laugh',
    imageUrl: '/memes/wallah_hilwa.svg',
  },
  {
    id: 'ya_salam',
    label: 'يا سلاااام',
    caption: 'يا سلاااام على الأداء 😎',
    category: 'hype',
    imageUrl: '/memes/ya_salam.svg',
  },
  {
    id: 'gg',
    label: 'GG يا بطل',
    caption: 'GG لعبت صح 🏆',
    category: 'hype',
    imageUrl: '/memes/gg.svg',
  },
  {
    id: 'legend',
    label: 'أسطورة البث',
    caption: 'أسطورة البث بلا منازع 👑',
    category: 'stream',
    imageUrl: '/memes/legend.svg',
  },
  {
    id: 'wait_live',
    label: 'وين البث؟',
    caption: 'منتظرين البث على KICK 📺',
    category: 'stream',
    imageUrl: '/memes/wait_live.svg',
  },
  {
    id: 'shocked',
    label: 'أمااا عاد?!',
    caption: 'أمااا عاد?! وش ذا اللقطة 😱',
    category: 'laugh',
    imageUrl: '/memes/shocked.svg',
  },
  {
    id: 'focus',
    label: 'ركز يا كابتن',
    caption: 'ركز يا كابتن الوضع جدي 🎯',
    category: 'laugh',
    imageUrl: '/memes/focus.svg',
  },
  {
    id: 'shokran',
    label: 'شكراً من ذوقك',
    caption: 'شكراً لك يا راقي 🤝',
    category: 'respect',
    imageUrl: '/memes/shokran.svg',
  },
  {
    id: 'hype',
    label: 'ولّع القروب',
    caption: 'القروب مولّع الليلة ⚡',
    category: 'hype',
    imageUrl: '/memes/hype.svg',
  },
  {
    id: 'salute',
    label: 'تحية لريسبكت',
    caption: 'تحية لمجتمع RESPECT ZONE 🛡️',
    category: 'respect',
    imageUrl: '/memes/salute.svg',
  },
];
