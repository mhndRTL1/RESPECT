import type { KickStreamItem, RespectStreamerEntry } from '../types.ts';

export const RESPECT_ROSTER: RespectStreamerEntry[] = [
  // المباشرون / الأولوية العليا
  { slug: 'drb7h', displayName: 'Drb7h', characterName: 'كافح المكافح', category: 'Respect RP' },
  { slug: 'ib6h', displayName: 'IB6h(بيتا)', characterName: 'داميان سيلفر', category: 'Respect RP' },
  { slug: 'zaikrx', displayName: 'ZAiKRx', characterName: 'ايريك سلفاتور | ريك هوبر', category: 'Respect RP' },
  { slug: 'al_hashidi', displayName: 'Al_Hashidi', characterName: 'سعيد الحاشدي | ذباح الحاشدي', category: 'Respect RP' },
  { slug: 'nasser', displayName: 'NASSER', characterName: 'ناصر مناور', category: 'Respect RP' },
  { slug: 'mmmd', displayName: 'Mmmd', characterName: 'فيصل فهاد', category: 'Respect RP' },
  { slug: 'legendz', displayName: 'LEGENDZ', characterName: 'ايفان', category: 'Respect RP' },
  { slug: 'lhamza', displayName: 'lHamza', characterName: 'يعقوب صلاح', category: 'Respect RP' },
  { slug: '7ouda_11', displayName: '7OUDA_11', characterName: 'ديمون سلفاتور', category: 'Respect RP' },
  { slug: 'iaymanahmed', displayName: 'iAymanAhmed', characterName: 'عواد فهد', category: 'Respect RP' },
  { slug: 'votrex', displayName: 'votrex', characterName: 'محمد حسين', category: 'Respect RP' },

  // بقية ستريمرز مجتمع ريسبكت
  { slug: 'erorr_66', displayName: 'Erorr_66', characterName: 'سالم فارس', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 4 دقائق' },
  { slug: 'xmrzwq', displayName: 'xmrzwq', characterName: 'مرزوق', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 12 دقيقة' },
  { slug: 'w1pey', displayName: 'w1pey', characterName: 'مايكي برادلي', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 51 دقيقة' },
  { slug: 'sayko_911', displayName: 'Sayko_911', characterName: 'حربي الزير', category: 'Respect RP', lastSeenHint: 'آخر بث قبل ساعة واحدة' },
  { slug: 'klash', displayName: 'كلاش', characterName: 'باتريك كلارك', category: 'Respect RP', lastSeenHint: 'آخر بث قبل ساعة واحدة' },
  { slug: 'zyad-awny', displayName: 'Zyad_Awny', characterName: 'أحمد منسي', category: 'Respect RP', lastSeenHint: 'آخر بث قبل ساعتين' },
  { slug: 'sodry', displayName: 'SODRY', characterName: 'Respect RP', category: 'Respect RP', lastSeenHint: 'آخر بث قبل ساعتين' },
  { slug: '7-moode', displayName: '7_moode', characterName: 'شاهين محمد', category: 'Respect RP', lastSeenHint: 'آخر بث قبل ساعتين' },
  { slug: 'ogxhusni', displayName: 'OGxHusni', characterName: 'Respect RP', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 3 ساعات' },
  { slug: 'moustache', displayName: 'moustache', characterName: 'كاسبر باترينوس', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 3 ساعات' },
  { slug: 'x3bthx', displayName: 'x3bthx', characterName: 'غازي حمود', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 4 ساعات' },
  { slug: 'hbad', displayName: 'هباد', characterName: 'هباد بونشر', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 7 ساعات' },
  { slug: 'kwild', displayName: 'kwild', characterName: 'نازاريو داليما', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 10 ساعات' },
  { slug: 'eso0_1', displayName: 'ESO0_1', characterName: 'ايسو مارتن', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 11 ساعة' },
  { slug: 'abosmrh', displayName: 'ABOSMRH', characterName: 'مشاري سلطان', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 12 ساعة' },
  { slug: 'reckless_rap', displayName: 'RecKLesS_Rap', characterName: 'ريكلس الالماسي', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 15 ساعة' },
  { slug: 'dnoo_2', displayName: 'Dnoo_2', characterName: 'دنيا هتان', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 15 ساعة' },
  { slug: 'iizni', displayName: 'ايزن', characterName: 'ايزن', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 16 ساعة' },
  { slug: 'ogabdullah', displayName: 'Ogabdlh', characterName: 'ابو محمد', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 18 ساعة' },
  { slug: 'jaber1', displayName: 'جابر احمد', characterName: 'جابر احمد', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 20 ساعة' },
  { slug: 'imahal', displayName: 'IMAHAI', characterName: 'مها علي', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 21 ساعة' },
  { slug: 'waakd', displayName: 'Waakd', characterName: 'واكد الفيصل', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 23 ساعة' },
  { slug: 'reald8sh', displayName: 'RealD8sh', characterName: 'دغش', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 23 ساعة' },
  { slug: '0klf', displayName: 'ابو خلف', characterName: 'خلف سعود', category: 'Respect RP', lastSeenHint: 'آخر بث قبل يوم واحد' },
  { slug: 'ic4c', displayName: 'iC4C', characterName: 'سيف الانصاري', category: 'Respect RP', lastSeenHint: 'آخر بث قبل يوم واحد' },
  { slug: 'tadido', displayName: 'Tadido', characterName: 'عسكري (لؤي الباهي). مجرم (تادي البحري )', category: 'Respect RP', lastSeenHint: 'آخر بث قبل يوم واحد' },
  { slug: 'hook', displayName: 'Hook', characterName: 'سيف عبيد', category: 'Respect RP', lastSeenHint: 'آخر بث قبل يوم واحد' },
  { slug: 'almhlhl1', displayName: 'ALMHLHL', characterName: 'حمزة الخياط', category: 'Respect RP', lastSeenHint: 'آخر بث قبل يوم واحد' },
  { slug: 'omar_enjoy', displayName: 'omar_enjoy', characterName: 'شجاع القيصر', category: 'Respect RP', lastSeenHint: 'آخر بث قبل يوم واحد' },
  { slug: 'ijasem', displayName: 'iJasem', characterName: 'جاسم صقر', category: 'Respect RP', lastSeenHint: 'آخر بث قبل يوم واحد' },
  { slug: 'xya7ya', displayName: 'xYa7ya', characterName: 'جون ماركوس', category: 'Respect RP', lastSeenHint: 'آخر بث قبل يوم واحد' },
  { slug: 'evil28', displayName: 'EVIL28', characterName: 'Respect RP', category: 'Respect RP', lastSeenHint: 'آخر بث قبل يوم واحد' },
  { slug: 'z90z', displayName: 'Z90', characterName: 'Respect RP', category: 'Respect RP', lastSeenHint: 'آخر بث قبل يومين' },
  { slug: 'falcon212c', displayName: 'Falcon212c', characterName: 'كارلوس استافش', category: 'Respect RP', lastSeenHint: 'آخر بث قبل يومين' },
  { slug: 'abu5lil', displayName: 'Abu5lil', characterName: 'خليل احمد', category: 'Respect RP', lastSeenHint: 'آخر بث قبل يومين' },
  { slug: 'sam-722', displayName: 'sam_722', characterName: 'تميم التميمي', category: 'Respect RP', lastSeenHint: 'آخر بث قبل يومين' },
  { slug: 'n33na3', displayName: 'N33NA3', characterName: 'ايثان سكوفيلد', category: 'Respect RP', lastSeenHint: 'آخر بث قبل يومين' },
  { slug: 'houssamskay', displayName: 'HOUSSAMSKAY', characterName: 'يوسف اليوسفي', category: 'Respect RP', lastSeenHint: 'آخر بث قبل يومين' },
  { slug: 'xnora1', displayName: 'xNora1', characterName: 'نارا فهد', category: 'Respect RP', lastSeenHint: 'آخر بث قبل يومين' },
  { slug: 'rp2or', displayName: 'Rp2or', characterName: 'مجيدوه', category: 'Respect RP', lastSeenHint: 'آخر بث قبل يومين' },
  { slug: 'jabarti_26', displayName: 'jabarti_26', characterName: 'جبرتي', category: 'Respect RP', lastSeenHint: 'آخر بث قبل يومين' },
  { slug: 'i0lina', displayName: 'i0lina', characterName: 'لينا سعد', category: 'Respect RP', lastSeenHint: 'آخر بث قبل يومين' },
  { slug: 'teamplss', displayName: 'Teamplss', characterName: 'ابو عبدالله', category: 'Respect RP', lastSeenHint: 'آخر بث قبل يومين' },
  { slug: 'ogzstark', displayName: 'OGzSTARK', characterName: 'Respect RP', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 3 أيام' },
  { slug: 'fd59', displayName: 'FD59', characterName: 'فهد العجمي', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 3 أيام' },
  { slug: 'ibra49', displayName: 'أبرا', characterName: 'Respect RP', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 3 أيام' },
  { slug: 't_hr', displayName: 'T_HR', characterName: 'انزو سلفاتور', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 3 أيام' },
  { slug: 'om0h', displayName: 'ابو حميد', characterName: 'الفاجعه', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 3 أيام' },
  { slug: 'xkndr', displayName: 'xKnDr', characterName: 'عبدالله الوليد', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 4 أيام' },
  { slug: 'm7vb', displayName: 'M7vb', characterName: 'ابو شوو', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 4 أيام' },
  { slug: 'kai-azn', displayName: 'KAI_AZN', characterName: 'كاي وولفرد', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 5 أيام' },
  { slug: 'm07amd_k', displayName: 'M07AMD_K', characterName: 'عزام عبدالله', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 5 أيام' },
  { slug: 'i1maram', displayName: 'i1Maram', characterName: 'مرام القيصر', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 5 أيام' },
  { slug: 'aborashid', displayName: 'Aborashid', characterName: 'Respect RP', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 5 أيام' },
  { slug: 'kaizo90', displayName: 'كايزو', characterName: 'خالد محمد', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 6 أيام' },
  { slug: 'meowww_17', displayName: 'MEOW', characterName: 'اشلي متعب', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 6 أيام' },
  { slug: 'ifono', displayName: 'IFONO', characterName: 'ايفونو', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 6 أيام' },
  { slug: 'hadipunisher', displayName: 'HadiPUNISHER', characterName: 'هادي بونشر', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 6 أيام' },
  { slug: 'i2reap', displayName: 'i2Reap', characterName: 'عبد الودود البرماوي', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 6 أيام' },
  { slug: 'only1amjed', displayName: 'أمجد', characterName: 'أمجد منور', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 6 أيام' },
  { slug: 'isaad', displayName: 'سعد', characterName: 'سعد محمد', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 6 أيام' },
  { slug: 'qucs', displayName: 'qucs', characterName: 'سعود مساعد', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 6 أيام' },
  { slug: 'f1aisal', displayName: 'F1aisal', characterName: 'عقاب المخلوط', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 6 أيام' },
  { slug: 'abonamer305', displayName: 'AboNamer305', characterName: 'محمد العبادي', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 7 أيام' },
  { slug: 'drex-7a', displayName: 'DREX_7A', characterName: 'Respect RP', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 7 أيام' },
  { slug: 'nefoxd', displayName: 'NEFOXD', characterName: 'مفرح محمد', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 7 أيام' },
  { slug: 'nxpapillon', displayName: 'NxPapillon', characterName: 'مارك', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 7 أيام' },
  { slug: 'eeid', displayName: 'eeid', characterName: 'كور', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 7 أيام' },
  { slug: 'aymnalsatam', displayName: 'AYMNALSATAM', characterName: 'ايمن السطام', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 8 أيام' },
  { slug: '66blo', displayName: '6blo', characterName: 'Respect RP', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 8 أيام' },
  { slug: 'okb8', displayName: 'OKB8', characterName: 'عيسى عبيد', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 8 أيام' },
  { slug: 'wld-makah', displayName: 'ولد مكه', characterName: 'Respect RP', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 8 أيام' },
  { slug: 'boqamar', displayName: 'الادميرال', characterName: 'كارل', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 9 أيام' },
  { slug: 'abo8alyy', displayName: 'ABO8ALYY', characterName: 'حسام الحديدي', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 9 أيام' },
  { slug: 'id7o', displayName: 'ID7O', characterName: 'سايكو دام', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 9 أيام' },
  { slug: 'abo_khrbaa', displayName: 'Abo_Khrbaa', characterName: 'ايزاك بروباتوف', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 10 أيام' },
  { slug: 'seagull', displayName: 'Seagull', characterName: 'ستيف روجرز', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 10 أيام' },
  { slug: 'fhlwy', displayName: 'Fhlwy', characterName: 'زين العطار', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 10 أيام' },
  { slug: 'wolf', displayName: 'wolf', characterName: 'ثابر المثابر', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 11 يومًا' },
  { slug: 'x3bod-7', displayName: 'X3BOD_7', characterName: 'اندريه', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 12 يومًا' },
  { slug: 'aboremma', displayName: 'Aboreamma', characterName: 'خيال الشمري', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 14 يومًا' },
  { slug: 'mshary_1', displayName: 'مشاري', characterName: 'نوماس', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 14 يومًا' },
  { slug: 'ighalb', displayName: 'iGHALB', characterName: 'يوسف الغالب', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 16 يومًا' },
  { slug: 'c3ip', displayName: 'c3ip', characterName: 'سلاي محمد', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 17 يومًا' },
  { slug: 'hilrshild', displayName: 'هيلر', characterName: 'عبد الله محمد', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 17 يومًا' },
  { slug: 'rayan_a3', displayName: 'RAYAN_A3', characterName: 'ريان مبارك | المفتش', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 18 يومًا' },
  { slug: 'rayn', displayName: 'RAYN', characterName: 'جبران', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 18 يومًا' },
  { slug: 'riottive', displayName: 'Riottive', characterName: 'ريــو - RIO', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 18 يومًا' },
  { slug: 's5b', displayName: 'S5B', characterName: 'ماثيو ستانلي', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 19 يومًا' },
  { slug: '3oud1', displayName: '3oud1', characterName: 'فهد الحذيفي', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 20 يومًا' },
  { slug: 'imonkey_d', displayName: 'iMonkey_D', characterName: 'لوكاس', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 20 يومًا' },
  { slug: 'rogr', displayName: 'ROGR', characterName: 'نهار فهد', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 20 يومًا' },
  { slug: '4mjd', displayName: '4mjd امجد', characterName: 'امجد الفهد', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 21 يومًا' },
  { slug: 'm9_c', displayName: 'm9_c', characterName: 'ابوعسره', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 21 يومًا' },
  { slug: 'peerless', displayName: 'Peerless', characterName: 'عزام عبيد', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 23 يومًا' },
  { slug: 'iimad', displayName: 'iiMaD', characterName: 'سهيل شداد', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 25 يومًا' },
  { slug: 'alrnd', displayName: 'ALRND', characterName: 'جلال العز', category: 'Respect RP', lastSeenHint: 'آخر بث قبل 32 يومًا' },
  { slug: 'graficsaw', displayName: 'Graficsaw', characterName: 'Respect RP', category: 'Respect RP', lastSeenHint: 'آخر بث غير متاح' },
  { slug: 'musab', displayName: 'Musab', characterName: 'مصعب الحارثي', category: 'Respect RP', lastSeenHint: 'آخر بث غير متاح' },
  { slug: 'taf86', displayName: 'TAF86', characterName: 'تركي المخلوط', category: 'Respect RP', lastSeenHint: 'آخر بث غير متاح' },
  { slug: 'iiazo3', displayName: 'عزام الجهني', characterName: 'Respect RP', category: 'Respect RP', lastSeenHint: 'آخر بث غير متاح' },
  { slug: 'badar-922', displayName: 'BDR_922', characterName: 'بدر جمعان', category: 'Respect RP', lastSeenHint: 'آخر بث غير متاح' },
  { slug: 'ab03z0z', displayName: 'Abo3zoz', characterName: 'ابو عزوز', category: 'Respect RP', lastSeenHint: 'آخر بث غير متاح' },
  { slug: 'a7mad_bom', displayName: 'A7mad_bom', characterName: 'العسكري ثابت الثابت', category: 'Respect RP', lastSeenHint: 'آخر بث غير متاح' },
  { slug: 'drb7h12090', displayName: 'NG', characterName: 'فيكتور سوكولوف', category: 'Respect RP', lastSeenHint: 'آخر بث غير متاح' },
  { slug: 'fhx8', displayName: 'fhx8', characterName: 'فراس عسيري', category: 'Respect RP', lastSeenHint: 'آخر بث غير متاح' },
  { slug: '1m7c', displayName: 'm7c', characterName: 'محسن الحسان', category: 'Respect RP', lastSeenHint: 'آخر بث غير متاح' },
  { slug: 'zeus1i', displayName: 'zeus1i', characterName: 'ثامر محمد / سلامة المقدام', category: 'Respect RP', lastSeenHint: 'آخر بث غير متاح' },
  { slug: 'klqo7', displayName: 'عبد ااكريم', characterName: 'صامد الفهد', category: 'Respect RP', lastSeenHint: 'آخر بث غير متاح' },
  { slug: 'dmt_raghad', displayName: 'رغد', characterName: 'رغد معين', category: 'Respect RP', lastSeenHint: 'آخر بث غير متاح' },
  { slug: 'birthdays', displayName: 'فهد المحزم', characterName: 'Respect RP', category: 'Respect RP', lastSeenHint: 'آخر بث غير متاح' },
  { slug: 'saqr_eg', displayName: 'SAQR', characterName: 'صقر محمد', category: 'Respect RP', lastSeenHint: 'آخر بث غير متاح' },
  { slug: 'abumunirah', displayName: 'ABUMUNIRAH', characterName: 'ابو منيره', category: 'Respect RP', lastSeenHint: 'آخر بث غير متاح' },
];

export const RESPECT_ROSTER_MAP = new Map<string, RespectStreamerEntry>(
  RESPECT_ROSTER.map((item) => [item.slug.toLowerCase(), item])
);

export function rosterEntryToStreamItem(
  entry: RespectStreamerEntry,
  cachedAvatar?: string
): KickStreamItem {
  const slug = entry.slug.toLowerCase();
  const cat = entry.category || 'Respect RP';
  return {
    slug,
    username: slug,
    displayName: entry.displayName,
    characterName: entry.characterName,
    title: entry.characterName && entry.characterName !== 'Respect RP'
      ? `${entry.characterName} · @${slug}`
      : `@${slug}`,
    category: cat,
    categoryAr: cat,
    language: 'ar',
    isLive: false,
    viewersCount: 0,
    viewerDelta1h: 0,
    followersCount: 0,
    thumbnailUrl: cachedAvatar || entry.avatarUrl || '',
    avatarUrl: cachedAvatar || entry.avatarUrl || '',
    playbackUrl: null,
    chatroomId: null,
    startedAt: '',
    lastBroadcastAt: null,
    lastSeenHint: entry.lastSeenHint,
    isRespectMember: true,
    qualities: ['1080p60', '720p60', '480p', '360p'],
    accentTheme: '#7A00FF',
  };
}

export function sortRespectStreams(items: KickStreamItem[]): KickStreamItem[] {
  const rosterOrder = new Map<string, number>();
  RESPECT_ROSTER.forEach((r, idx) => rosterOrder.set(r.slug.toLowerCase(), idx));

  return [...items].sort((a, b) => {
    // 1. Online (Live) ALWAYS before Offline
    if (a.isLive !== b.isLive) {
      return a.isLive ? -1 : 1;
    }
    // 2. Online sorted by highest viewersCount descending
    if (a.isLive && b.isLive) {
      if (b.viewersCount !== a.viewersCount) {
        return b.viewersCount - a.viewersCount;
      }
    }
    // 3. Offline sorted by most recent lastBroadcastAt if available, then roster order
    const tA = a.lastBroadcastAt ? new Date(a.lastBroadcastAt).getTime() : 0;
    const tB = b.lastBroadcastAt ? new Date(b.lastBroadcastAt).getTime() : 0;
    if (tA !== tB) {
      return tB - tA;
    }
    const idxA = rosterOrder.get(a.slug.toLowerCase()) ?? 9999;
    const idxB = rosterOrder.get(b.slug.toLowerCase()) ?? 9999;
    return idxA - idxB;
  });
}
