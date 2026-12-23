import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Languages } from 'lucide-react';

/**
 * Minimal translations for the admin dashboard. English text is the key; Arabic
 * is looked up in AR. Arabic is the default; the choice is kept in localStorage.
 * Components call `const { t } = useLang()` so they re-render on a language switch.
 */
export type Lang = 'ar' | 'en';

const STORAGE_KEY = 'lang';
let current: Lang = localStorage.getItem(STORAGE_KEY) === 'en' ? 'en' : 'ar';

type Vars = Record<string, string | number | null | undefined>;

export function translate(en: string, vars?: Vars): string {
  let s = current === 'ar' ? (AR[en] ?? en) : en;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v ?? ''));
  return s;
}

export const currentLang = () => current;
export const dateLocale = () => (current === 'ar' ? 'ar-LY' : 'en-GB');

function applyToDocument(lang: Lang) {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  document.title = lang === 'ar' ? 'إدارة المفقودات' : 'Lost & Found Admin';
}
applyToDocument(current);

interface LangState {
  lang: Lang;
  t: typeof translate;
  toggle: () => void;
}

const Ctx = createContext<LangState>({ lang: current, t: translate, toggle: () => {} });

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(current);
  useEffect(() => applyToDocument(lang), [lang]);

  const toggle = () => {
    const next: Lang = current === 'ar' ? 'en' : 'ar';
    current = next;
    localStorage.setItem(STORAGE_KEY, next);
    setLang(next);
  };

  // A fresh `t` per language so memoised consumers also notice the change.
  return <Ctx.Provider value={{ lang, t: (en, vars) => translate(en, vars), toggle }}>{children}</Ctx.Provider>;
}

export const useLang = () => useContext(Ctx);

/** Button that switches between Arabic and English. */
export function LanguageToggle({ className = 'btn-ghost' }: { className?: string }) {
  const { lang, toggle } = useLang();
  return (
    <button type="button" className={className} onClick={toggle} title={lang === 'ar' ? 'Switch to English' : 'التبديل إلى العربية'}>
      <Languages size={16} aria-hidden /> {lang === 'ar' ? 'English' : 'العربية'}
    </button>
  );
}

// ---------- names stored in English / as slugs ----------
const CITIES: Record<string, string> = {
  Tripoli: 'طرابلس',
  Benghazi: 'بنغازي',
  Misrata: 'مصراتة',
  Zawiya: 'الزاوية',
  Bayda: 'البيضاء',
  Gharyan: 'غريان',
  Tobruk: 'طبرق',
  Ajdabiya: 'أجدابيا',
  Zliten: 'زليتن',
  Sabha: 'سبها',
  Sirte: 'سرت',
  Khoms: 'الخمس',
  Derna: 'درنة',
  Sabratha: 'صبراتة',
  Zuwara: 'زوارة',
  Marj: 'المرج',
  'Bani Walid': 'بني وليد',
  Tarhuna: 'ترهونة',
  Ghat: 'غات',
  Kufra: 'الكفرة',
};

const CATEGORIES: Record<string, [string, string]> = {
  wallet: ['Wallet / Purse', 'محفظة'],
  phone: ['Mobile phone', 'هاتف محمول'],
  electronics: ['Electronics', 'إلكترونيات'],
  keys: ['Keys', 'مفاتيح'],
  bag: ['Bag / Backpack', 'حقيبة'],
  documents: ['Documents / ID cards', 'وثائق / بطاقات'],
  cash: ['Cash / Money', 'نقود / مبلغ مالي'],
  jewelry: ['Jewelry / Watch', 'مجوهرات / ساعة'],
  clothing: ['Clothing', 'ملابس'],
  glasses: ['Glasses', 'نظارات'],
  pet: ['Pet', 'حيوان أليف'],
  other: ['Other', 'أخرى'],
};

// Report colours are stored as English keys (the app's colour list); AI colours use the same names.
const COLORS: Record<string, [string, string]> = {
  black: ['Black', 'أسود'],
  white: ['White', 'أبيض'],
  gray: ['Gray', 'رمادي'],
  grey: ['Gray', 'رمادي'],
  silver: ['Silver', 'فضي'],
  gold: ['Gold', 'ذهبي'],
  red: ['Red', 'أحمر'],
  blue: ['Blue', 'أزرق'],
  navy: ['Navy', 'كحلي'],
  green: ['Green', 'أخضر'],
  brown: ['Brown', 'بني'],
  beige: ['Beige', 'بيج'],
  yellow: ['Yellow', 'أصفر'],
  orange: ['Orange', 'برتقالي'],
  pink: ['Pink', 'وردي'],
  purple: ['Purple', 'بنفسجي'],
  multicolor: ['Multicolour', 'متعدد الألوان'],
};

/** Colour name in the current language; older free-text colours are shown as typed. */
export const colorName = (c: string | null | undefined) =>
  c ? (COLORS[c.trim().toLowerCase()]?.[current === 'ar' ? 1 : 0] ?? c) : '';

export const cityName = (c: string | null | undefined) => (c ? (current === 'ar' ? (CITIES[c] ?? c) : c) : '');
export const categoryName = (slug: string) => CATEGORIES[slug]?.[current === 'ar' ? 1 : 0] ?? slug;

/** English labels for status / type / role values; translated through AR. */
export const VALUE_LABELS: Record<string, string> = {
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
  matched: 'Matched',
  returned: 'Returned',
  closed: 'Closed',
  lost: 'Lost',
  found: 'Found',
  done: 'Done',
  failed: 'Failed',
  skipped: 'Skipped',
  suggested: 'Suggested',
  confirmed: 'Confirmed',
  dismissed: 'Dismissed',
  open: 'Open',
  resolved: 'Resolved',
  cancelled: 'Cancelled',
  admin: 'Admin',
  manager: 'Manager',
  moderator: 'Moderator',
  user: 'User',
  blocked: 'Blocked',
  active: 'Active',
  all: 'All',
};
export const valueLabel = (v: string) => translate(VALUE_LABELS[v] ?? v);

const AR: Record<string, string> = {
  // Values
  Pending: 'قيد المراجعة',
  Approved: 'مقبول',
  Rejected: 'مرفوض',
  Matched: 'تمت المطابقة',
  Returned: 'تمت الإعادة',
  Closed: 'مغلق',
  Lost: 'مفقود',
  Found: 'معثور عليه',
  Done: 'مكتمل',
  Failed: 'فشل',
  Skipped: 'تم التخطي',
  Suggested: 'مقترح',
  Confirmed: 'مؤكد',
  Dismissed: 'مستبعد',
  Open: 'مفتوح',
  Resolved: 'تمت المعالجة',
  Cancelled: 'ملغى',
  Admin: 'مشرف',
  User: 'مستخدم',
  Blocked: 'محظور',
  All: 'الكل',

  // Shell
  'Lost & Found': 'المفقودات',
  Administration: 'لوحة الإدارة',
  Overview: 'نظرة عامة',
  Reports: 'البلاغات',
  Map: 'الخريطة',
  'AI matches': 'تطابقات الذكاء الاصطناعي',
  Claims: 'المطالبات',
  'Flagged content': 'المحتوى المُبلّغ عنه',
  'Possible duplicates': 'بلاغات مكررة محتملة',
  'Similarity {n}%': 'التشابه {n}%',
  'AI: same item ({n}%)': 'الذكاء الاصطناعي: نفس الغرض ({n}%)',
  'Earlier report': 'البلاغ الأقدم',
  'Newer report': 'البلاغ الأحدث',
  'Activity log': 'سجل النشاط',
  'Details': 'التفاصيل',
  'Details of “{title}”': 'تفاصيل «{title}»',
  'Deleted report': 'محذوف',
  'Approved a report': 'قبل بلاغًا',
  'Rejected a report': 'رفض بلاغًا',
  'Deleted a report': 'حذف بلاغًا',
  'Ran the analysis and matching again': 'أعاد التحليل والمطابقة',
  'Removed a photo': 'أزال صورة',
  'Marked the photos as fine': 'اعتبر الصور سليمة',
  'Removed a flagged report': 'أزال بلاغًا مُبلّغًا عنه',
  'Ignored a flag on a report': 'تجاهل إبلاغًا عن بلاغ',
  'Ignored a complaint about an account': 'تجاهل شكوى عن حساب',
  'Closed a report as a duplicate': 'أغلق بلاغًا مكررًا',
  'Said two reports are not duplicates': 'استبعد تكرار بلاغين',
  'Blocked an account': 'حظر حسابًا',
  'Unblocked an account': 'ألغى حظر حساب',
  'Added a moderator': 'أضاف مشرفًا',
  'Gave a staff member a new password': 'أعطى موظفًا كلمة مرور جديدة',
  'Removed a staff member': 'حذف موظفًا',
  'Kind of action': 'نوع الإجراء',
  'Staff member': 'الموظف',
  'All staff': 'كل الموظفين',
  'Staff': 'الموظفون',
  'Photos': 'الصور',
  'Action': 'الإجراء',
  'About': 'بخصوص',
  'By': 'بواسطة',
  'When': 'الوقت',
  'Reason: {reason}': 'السبب: {reason}',
  'Nothing recorded': 'لا يوجد شيء مسجل',
  'Decisions made in the dashboard appear here.': 'تظهر هنا القرارات التي تُتخذ في لوحة الإدارة.',
  'Nothing is being recorded yet. Run database file number 0024 first.': 'لا يُسجَّل شيء بعد. شغّل ملف قاعدة البيانات رقم 0024 أولًا.',
  'Show less': 'عرض أقل',
  'Open report': 'فتح البلاغ',
  'Posted by {name}': 'نشره: {name}',
  'Posted by': 'صاحب البلاغ',
  'Enlarge photo': 'تكبير الصورة',
  'No description': 'لا يوجد وصف',
  'Same': 'متطابق',
  'Different': 'مختلف',
  'Not known': 'غير معروف',
  'Item (as the AI read it)': 'الغرض (كما قرأه الذكاء الاصطناعي)',
  'Distinguishing marks': 'العلامات المميزة',
  'Distance not known': 'المسافة غير معروفة',
  '{n} m apart': 'المسافة بينهما {n} م',
  '{n} km apart': 'المسافة بينهما {n} كم',
  'Same day': 'في نفس اليوم',
  '1 day apart': 'الفرق يوم واحد',
  '2 days apart': 'الفرق يومان',
  '{n} days apart': 'الفرق {n} أيام',
  'Same account': 'نفس الحساب',
  'Property': 'الخاصية',
  'Match': 'تطابق',
  'Photo': 'الصورة',
  'Has an accepted request: keep this one': 'عليه طلب مقبول: أبقِ هذا البلاغ',
  'Close this one as duplicate': 'أغلق هذا كمكرر',
  'Close “{title}” as a duplicate?': 'إغلاق «{title}» كبلاغ مكرر؟',
  'The report is hidden and its owner is told that another report describes the same item. The other report stays open.':
    'يُخفى البلاغ ويُبلَّغ صاحبه أن بلاغاً آخر يصف نفس الغرض. البلاغ الآخر يبقى مفتوحاً.',
  'Close as duplicate': 'إغلاق كمكرر',
  'Not the same item': 'ليس نفس الغرض',
  'No possible duplicates right now.': 'لا توجد بلاغات مكررة محتملة حالياً.',
  Users: 'المستخدمون',
  'Users & staff': 'المستخدمون والموظفون',
  'Loading…': 'جارٍ التحميل…',
  'Administrator access required': 'يلزم صلاحية مشرف',
  'This account is not an administrator of the Lost & Found platform.': 'هذا الحساب ليس مشرفًا على منصة المفقودات.',
  'Sign out': 'تسجيل الخروج',
  Close: 'إغلاق',
  'Request failed ({status})': 'فشل الطلب ({status})',

  // Login
  'Administrator sign in': 'تسجيل دخول المشرف',
  'E-mail': 'البريد الإلكتروني',
  Password: 'كلمة المرور',
  'Signing in…': 'جارٍ تسجيل الدخول…',
  'Sign in': 'تسجيل الدخول',

  // Overview
  'Pending review': 'قيد المراجعة',
  'Reports waiting for approval': 'بلاغات بانتظار الموافقة',
  'Total reports': 'إجمالي البلاغات',
  '{lost} lost · {found} found': '{lost} مفقود · {found} معثور عليه',
  '{n} reports matched': '{n} بلاغ تمت مطابقته',
  'Items returned': 'أغراض أُعيدت',
  '{n}% of lost reports': '{n}% من بلاغات الفقدان',
  '{n} blocked': '{n} محظور',
  'Open flags': 'بلاغات إساءة مفتوحة',
  'Suspicious content reports': 'بلاغات عن محتوى مشبوه',
  'Pending claims': 'مطالبات معلّقة',
  'Ownership verifications': 'عمليات التحقق من الملكية',
  'New reports — last 30 days': 'البلاغات الجديدة — آخر 30 يومًا',
  'Most frequently lost items': 'أكثر الأغراض فقدانًا',
  'Reports by area of Tripoli': 'البلاغات حسب مناطق طرابلس',
  'Each report is counted in the area nearest to its point on the map.': 'يُحسب كل بلاغ في أقرب منطقة لنقطته على الخريطة.',
  'Lost reports': 'بلاغات الفقدان',
  'Reports by city': 'البلاغات حسب المدينة',
  City: 'المدينة',
  Total: 'المجموع',

  // Reports
  '{n} report(s)': '{n} بلاغ',
  'Lost & found': 'مفقود ومعثور عليه',
  'Lost only': 'المفقود فقط',
  'Found only': 'المعثور عليه فقط',
  'Filter reports': 'تصفية البلاغات',
  'Filter accounts': 'تصفية الحسابات',
  'Account type': 'نوع الحساب',
  'App users': 'مستخدمو التطبيق',
  'Dashboard staff': 'موظفو الداشبورد',
  'Results for “{q}”': 'نتائج البحث عن «{q}»',
  Search: 'بحث',
  Item: 'الغرض',
  Type: 'النوع',
  Category: 'الفئة',
  Date: 'التاريخ',
  AI: 'الذكاء الاصطناعي',
  Status: 'الحالة',
  Submitted: 'تاريخ الإرسال',
  'by {name}': 'بواسطة {name}',
  'Show more': 'عرض المزيد',
  'Could not load more.': 'تعذّر تحميل المزيد.',
  'Showing {n} of {total}': 'المعروض {n} من {total}',
  'Try again': 'إعادة المحاولة',
  'The owner changed this report while you were reading it. Read it again before approving.': 'غيّر صاحب البلاغ النص وأنت تقرؤه. اقرأه من جديد قبل القبول.',
  'The AI saw what may be a sensitive document in a photo. Check the photos.': 'رأى الذكاء الاصطناعي ما قد يكون وثيقة حساسة في إحدى الصور. راجع الصور.',
  'Remove this photo from the report?': 'إزالة هذه الصورة من البلاغ؟',
  'The rest of the report stays. Its owner is told that a photo that may show personal data was removed.': 'يبقى باقي البلاغ كما هو، ويُبلَّغ صاحبه بأن صورة قد تُظهر بيانات شخصية أُزيلت.',
  'Remove the photo': 'أزل الصورة',
  'May show personal data. Hidden from other people until you decide.': 'قد تُظهر بيانات شخصية. مخفية عن الناس حتى تقرر.',
  'Blur again': 'أعد التغبيش',
  'Show the photos': 'اعرض الصور',
  'The photos are fine': 'الصور سليمة',
  Clear: 'إزالة',
  'Look again': 'راجع من جديد',
  'Photos to check': 'صور تحتاج مراجعة',
  'No reports here.': 'لا توجد بلاغات هنا.',
  Report: 'بلاغ',
  'no city': 'بدون مدينة',
  Description: 'الوصف',
  'Colour: {color} · Brand: {brand} · Reported by {name}': 'اللون: {color} · العلامة التجارية: {brand} · أبلغ عنه {name}',
  'AI analysis (Claude Haiku)': 'تحليل الذكاء الاصطناعي (Claude Haiku)',
  'Item: {item} · Colours: {colors} · Brand: {brand} · Model: {model}': 'الغرض: {item} · الألوان: {colors} · العلامة التجارية: {brand} · الطراز: {model}',
  'Marks: {marks}': 'العلامات المميزة: {marks}',
  'Keywords: {keywords}': 'الكلمات المفتاحية: {keywords}',
  '⚠ The photo may show a sensitive document — consider rejecting or asking the user to re-upload.':
    '⚠ قد تُظهر الصورة وثيقة حساسة — فكّر في الرفض أو طلب إعادة رفعها من المستخدم.',
  'Not analysed yet.': 'لم يُحلَّل بعد.',
  'Re-run analysis & matching': 'إعادة التحليل والمطابقة',
  'Proposed matches': 'التطابقات المقترحة',
  'User flags': 'بلاغات المستخدمين',
  'Rejection reason: {reason}': 'سبب الرفض: {reason}',
  Moderation: 'الإشراف',
  'Approve & publish': 'قبول ونشر',
  'Reason for rejection': 'سبب الرفض',
  Reject: 'رفض',
  Delete: 'حذف',
  'Delete this report permanently? This cannot be undone.': 'حذف هذا البلاغ نهائيًا؟ لا يمكن التراجع عن ذلك.',

  // Users
  '{n} user(s)': '{n} مستخدم',
  'Name or phone number': 'الاسم أو رقم الهاتف',
  'It has an open chat. The chat will end, and the other person will be told.': 'عليه محادثة مفتوحة. ستنتهي المحادثة ويصل إشعار للطرف الثاني.',
  'Its photos and matches will be deleted too.': 'ستُحذف معه صوره وتطابقاته.',
  'Its photos and matches will be deleted too, and its owner will not be told. To only hide it, reject it instead.': 'ستُحذف معه صوره وتطابقاته، ولن يصل إشعار لصاحبه. إذا أردت إخفاءه فقط، ارفضه بدلاً من حذفه.',
  'The item went back to its owner, so the report stays on record as it is.': 'رجع الغرض لصاحبه، فيبقى البلاغ في السجل كما هو.',
  'It has a chat, so it cannot be deleted. Rejecting hides it.': 'عليه محادثة، فلا يمكن حذفه. الرفض يخفيه.',
  'This report is closed and cannot be published from here.': 'هذا البلاغ مغلق ولا يمكن نشره من هنا.',
  'Username': 'اسم المستخدم',
  'Staff sign in': 'دخول الموظفين',
  'Forgot your password? Ask the manager for a new one.': 'نسيت كلمة المرور؟ اطلب من المدير كلمة جديدة.',
  'This account has no access to the dashboard. Ask the manager.': 'هذا الحساب ليس له دخول للوحة. كلّم المدير.',
  'Choose your own password': 'اختر كلمة مرور خاصة بك',
  'The manager gave you a temporary password. Replace it to open the dashboard.': 'أعطاك المدير كلمة مرور مؤقتة. غيّرها لتفتح اللوحة.',
  'The temporary password': 'كلمة المرور المؤقتة',
  'Temporary password': 'كلمة المرور المؤقتة',
  'Current password': 'كلمة المرور الحالية',
  'New password': 'كلمة مرور جديدة',
  'New password again': 'أعد كتابة الكلمة الجديدة',
  'At least 8 characters': '8 حروف على الأقل',
  'Does not contain your username': 'لا تحتوي على اسم المستخدم',
  'Both boxes are the same': 'الكلمتان متطابقتان',
  'Save the new password': 'حفظ الكلمة الجديدة',
  'Change password': 'تغيير كلمة المرور',
  'Your password was changed. Other devices were signed out.': 'تغيّرت كلمة المرور، وتم تسجيل الخروج من الأجهزة الأخرى.',
  'Last sign-in': 'آخر دخول',
  'What you may do': 'صلاحياتك',
  'Allowed': 'مسموح',
  'Managers only': 'للمدير فقط',
  'Accept and reject reports': 'قبول البلاغات ورفضها',
  'Handle flagged content and duplicates': 'معالجة المحتوى المبلّغ عنه والمكرر',
  'See matches, contact requests and the map': 'رؤية التطابقات وطلبات التواصل والخريطة',
  'Delete reports for good': 'حذف البلاغات نهائياً',
  'Block accounts': 'حظر الحسابات',
  'Manage app users and staff': 'إدارة المستخدمين والموظفين',
  'Only a manager can delete a report.': 'حذف البلاغ للمدير فقط.',
  'Search for a report': 'ابحث عن بلاغ',
  'Add a moderator': 'إضافة مشرف',
  'The moderator was added': 'تمت إضافة المشرف',
  'Add and create a password': 'إضافة وإنشاء كلمة مرور',
  '3 to 30 English letters or digits, starting with a letter.': 'من 3 إلى 30 حرفاً إنجليزياً أو رقماً، ويبدأ بحرف.',
  'A moderator reviews reports and reported content. Deleting reports, blocking accounts and managing staff stay with the manager.': 'المشرف يراجع البلاغات والمحتوى المبلّغ عنه. حذف البلاغات وحظر الحسابات وإدارة الموظفين تبقى للمدير.',
  'This password is shown only once. Give it to the person yourself; they choose their own at the first sign-in.': 'تظهر هذه الكلمة مرة واحدة فقط. أعطها للشخص بنفسك، وسيختار كلمته الخاصة عند أول دخول.',
  'Copy': 'نسخ',
  'Copied': 'تم النسخ',
  'I saved it': 'حفظتها',
  'You': 'أنت',
  'no username': 'بدون اسم مستخدم',
  'still on the temporary password': 'لم يغيّر الكلمة المؤقتة',
  'Give {name} a new password?': 'إعطاء {name} كلمة مرور جديدة؟',
  'New password for {name}': 'كلمة مرور جديدة لـ {name}',
  'The old password stops at once and they are signed out everywhere.': 'تتوقف الكلمة القديمة فوراً، ويخرج من كل الأجهزة.',
  'Let in again': 'السماح بالدخول',
  'Stop': 'إيقاف',
  'Stop {name}? They cannot open the dashboard until you let them in again.': 'إيقاف {name}؟ لن يقدر على فتح اللوحة حتى تسمح له من جديد.',
  'Remove': 'إزالة',
  'Remove from the staff': 'إزالة من الموظفين',
  'Remove {name} from the staff?': 'إزالة {name} من الموظفين؟',
  'The account is deleted and cannot be brought back. To keep it for later, stop it instead.': 'يُحذف الحساب ولا يمكن إرجاعه. إذا أردته لاحقاً، أوقفه بدلاً من إزالته.',
  'Wrong username or password.': 'اسم المستخدم أو كلمة المرور غير صحيحة.',
  'Too many wrong passwords. Try again in 15 minutes.': 'محاولات خاطئة كثيرة. حاول بعد 15 دقيقة.',
  'Too many attempts. Try again in a few minutes.': 'محاولات كثيرة. حاول بعد دقائق.',
  'Sign-in is temporarily unavailable. Try again in a minute.': 'الدخول غير متاح الآن. حاول بعد دقيقة.',
  'This account has been stopped. Ask the manager.': 'هذا الحساب موقوف. كلّم المدير.',
  'The current password is wrong.': 'كلمة المرور الحالية غير صحيحة.',
  'Choose a password different from the current one.': 'اختر كلمة مختلفة عن الحالية.',
  'The password needs at least 8 characters.': 'كلمة المرور تحتاج 8 حروف على الأقل.',
  'The password is too long.': 'كلمة المرور طويلة جداً.',
  'The password must not contain the username.': 'يجب ألا تحتوي كلمة المرور على اسم المستخدم.',
  'This password is too easy to guess.': 'كلمة المرور هذه سهلة التخمين.',
  'This username is already taken.': 'اسم المستخدم هذا مستعمل.',
  'The username is 3 to 30 English letters or digits and starts with a letter.': 'اسم المستخدم من 3 إلى 30 حرفاً إنجليزياً أو رقماً، ويبدأ بحرف.',
  'Only a manager can do this.': 'هذا للمدير فقط.',
  'Change your temporary password first.': 'غيّر كلمة المرور المؤقتة أولاً.',
  'A manager can only be changed with the script.': 'حساب المدير يتغيّر بالسكربت فقط.',
  'Remove this account from the staff instead.': 'أزل هذا الحساب من الموظفين بدلاً من ذلك.',
  Manager: 'مدير',
  Moderator: 'مشرف',
  // Answers of the server
  'This item was returned to its owner. The report stays on record and cannot be changed.': 'رجع هذا الغرض لصاحبه، فيبقى البلاغ في السجل ولا يمكن تغييره.',
  'Only a pending or rejected report can be approved.': 'يمكن قبول البلاغ إذا كان قيد المراجعة أو مرفوضاً فقط.',
  'A returned item stays on record and cannot be deleted.': 'بلاغ الغرض الذي رجع لصاحبه يبقى في السجل ولا يُحذف.',
  'This report has a chat on record and cannot be deleted. Reject it instead: that hides it.': 'على هذا البلاغ محادثة، فلا يمكن حذفه. ارفضه بدلاً من ذلك ليختفي.',
  'Back to “{title}”': 'رجوع إلى «{title}»',
  'Show all ({n})': 'عرض الكل ({n})',
  'Show {n} found in the other filters': 'اعرض {n} موجود في الفلاتر الأخرى',
  Active: 'نشط',
  Name: 'الاسم',
  Phone: 'الهاتف',
  Role: 'الدور',
  Joined: 'تاريخ الانضمام',
  '(no name)': '(بدون اسم)',
  Unblock: 'إلغاء الحظر',
  Block: 'حظر',
  'this user': 'هذا المستخدم',
  'Block {name}?': 'حظر {name}؟',
  'Their reports will be hidden, and their requests and chats will end. The other people are told.': 'ستُخفى بلاغاته، وتنتهي طلباته ومحادثاته، ويُبلَّغ الأشخاص الآخرون.',
  'Remove administrator rights?': 'إزالة صلاحيات المشرف؟',
  'Grant administrator rights?': 'منح صلاحيات المشرف؟',
  'Make user': 'جعله مستخدمًا',
  'Make admin': 'جعله مشرفًا',
  'No users found.': 'لم يُعثر على مستخدمين.',

  // Claims
  'Ownership claims': 'مطالبات الملكية',
  "Claimants' answers compared with the finders' confidential verification details": 'إجابات المطالِبين مقارنةً بتفاصيل التحقق السرية لدى من وجد الغرض',
  "Claimant's answer": 'إجابة المطالِب',
  "Finder's secret": 'التفصيل السري لمن وجده',
  '(none set)': '(غير محدد)',
  Approve: 'قبول',
  'Reason (shown to the claimant):': 'السبب (يظهر للمطالِب):',
  'No claims yet.': 'لا توجد مطالبات بعد.',

  // Flags
  'Reports that users marked as suspicious, fake or abusive': 'بلاغات وصفها المستخدمون بأنها مشبوهة أو مزيفة أو مسيئة',
  '(deleted report)': '(بلاغ محذوف)',
  'Flag reason:': 'سبب الإبلاغ:',
  // Reported accounts
  Posts: 'المنشورات',
  Accounts: 'الحسابات',
  '{n} open reports': '{n} بلاغات مفتوحة',
  'Blocked by {n}': 'حظره {n} مستخدمين',
  'People who blocked this account in a chat': 'عدد الأشخاص الذين حظروا هذا الحساب في محادثة',
  'Fraud or asking for money': 'احتيال أو طلب مال',
  'Abuse or offensive language': 'إساءة أو ألفاظ مسيئة',
  'Claims an item that is not theirs': 'يدّعي ملكية غرض ليس له',
  'Something else': 'شيء آخر',
  'Reported by {name}': 'أبلغ عنه {name}',
  'Attached chat ({n} messages)': 'المحادثة المرفقة ({n} رسالة)',
  'No messages.': 'لا توجد رسائل.',
  'The reporter did not attach the chat; it stays private.': 'لم يُرفق المُبلِّغ المحادثة، فهي تبقى خاصة.',
  'Block this account?': 'حظر هذا الحساب؟',
  'Block account': 'حظر الحساب',
  'No account has been reported. All clear.': 'لم يُبلَّغ عن أي حساب. كل شيء سليم.',
  Dismiss: 'تجاهل',
  'Remove report': 'إزالة البلاغ',
  'Remove this report from the platform?': 'إزالة هذا البلاغ من المنصة؟',
  'Nothing to review.': 'لا شيء للمراجعة.',

  // Matches
  '(deleted)': '(محذوف)',
  'AI {ai} · filters {filters}': 'الذكاء الاصطناعي {ai} · عوامل التصفية {filters}',
  'Strong match (users notified)': 'تطابق قوي (تم إشعار المستخدمين)',
  'Possible match (no notification)': 'تطابق محتمل (بدون إشعار)',
  'Kind of item': 'نوع الغرض',
  Distance: 'المسافة',
  Time: 'الوقت',
  Marks: 'العلامات',
  '{km} km': '{km} كم',
  '{days} day(s)': '{days} يوم',
  'No matches yet.': 'لا توجد تطابقات بعد.',

  // Map
  'All statuses': 'كل الحالات',

  // Contact requests (admin view: status only, never content)
  Requests: 'الطلبات',
  'Contact requests': 'طلبات التواصل',
  'Pending requests': 'طلبات معلّقة',
  'Waiting for the report owner': 'بانتظار رد صاحب البلاغ',
  'The proof written by the requester and the finder’s verification detail are never shown here. Only the report owner can accept or reject a request.':
    'الدليل الذي كتبه صاحب الطلب والتفصيل السري لمن وجد الغرض لا يظهران هنا أبدًا. صاحب البلاغ وحده يقبل الطلب أو يرفضه.',
  Between: 'بين',
  Sent: 'تاريخ الإرسال',
  'No requests yet.': 'لا توجد طلبات بعد.',
  'Requests appear here when someone asks to contact the owner of a report.': 'تظهر الطلبات هنا عندما يطلب أحدهم التواصل مع صاحب بلاغ.',
  'Active reports': 'البلاغات النشطة',
  'All types': 'كل الأنواع',
  '{n} reports here': 'البلاغات في هذا المكان: {n}',
  'Open details': 'فتح التفاصيل',
  'The photo does not match the report': 'الصورة لا تطابق البلاغ',
  'The photo does not seem to show the reported item — check it before approving.': 'يبدو أن الصورة لا تُظهر الغرض المُبلَّغ عنه — راجعها قبل الموافقة.',

  // Design refresh — shell, shared states and dialogs
  General: 'عام',
  Insights: 'التحليلات',
  Management: 'الإدارة',
  '{n} waiting': '{n} بالانتظار',
  'Open menu': 'فتح القائمة',
  Breadcrumb: 'مسار التنقل',
  'Something went wrong': 'حدث خطأ ما',
  Retry: 'إعادة المحاولة',
  'Clear search': 'مسح البحث',
  Cancel: 'إلغاء',
  Confirm: 'تأكيد',
  Actions: 'الإجراءات',
  'No data yet.': 'لا توجد بيانات بعد.',
  'Try a different search or filter.': 'جرّب بحثًا أو تصفية مختلفة.',

  // Login
  'Welcome back': 'مرحبًا بعودتك',
  'Show password': 'إظهار كلمة المرور',
  'Hide password': 'إخفاء كلمة المرور',
  'Access is limited to authorised administrators.': 'الدخول مقتصر على المشرفين المخوّلين.',
  'Lost & Found Libya': 'المفقودات ليبيا',
  'Reuniting people with what they lost.': 'نُعيد إلى الناس ما فقدوه.',
  'The control centre for reviewing reports, overseeing AI matches and protecting the community.':
    'مركز التحكم لمراجعة البلاغات ومتابعة تطابقات الذكاء الاصطناعي وحماية المجتمع.',
  'AI analysis and matching for every report': 'تحليل ومطابقة بالذكاء الاصطناعي لكل بلاغ',
  'Ownership verification before any handover': 'تحقق من الملكية قبل أي تسليم',
  'Full oversight of claims, flags and users': 'إشراف كامل على المطالبات والبلاغات والمستخدمين',

  // Overview
  'City breakdown': 'التوزيع حسب المدينة',
  Share: 'النسبة',

  // Reports
  Colour: 'اللون',
  Colours: 'الألوان',
  Brand: 'العلامة التجارية',
  Model: 'الطراز',
  Place: 'المكان',
  'Reported by': 'أبلغ عنه',
  'Approved by': 'قبله',

  // Users

  // Claims
  'Approve this claim?': 'قبول هذه المطالبة؟',
  'A private chat opens between the finder and the claimant.': 'ستُفتح محادثة خاصة بين من وجد الغرض والمطالِب.',
  'Reject this claim?': 'رفض هذه المطالبة؟',
  'Note: {note}': 'ملاحظة: {note}',
  'Claims appear here when someone says a found item is theirs.': 'تظهر المطالبات هنا عندما يقول أحدهم إن غرضًا معثورًا عليه يخصه.',

  // Flags / matches
  'The community has not flagged anything. All clear.': 'لم يُبلّغ المجتمع عن أي شيء. كل شيء على ما يرام.',
  'Matches appear once reports are approved and analysed.': 'تظهر التطابقات بعد قبول البلاغات وتحليلها.',

  // Glass redesign
  Home: 'الرئيسية',
  Menu: 'القائمة',
  Matches: 'التطابقات',
  Account: 'الحساب',
  'Search for a user or a report': 'ابحث عن مستخدم أو بلاغ',
  'Search reports for “{q}”': 'ابحث في البلاغات عن «{q}»',
  'Search users for “{q}”': 'ابحث في المستخدمين عن «{q}»',
  Export: 'تصدير',
  'Waiting for your decision': 'بانتظار قرارك',
  'items need review': 'عناصر تحتاج مراجعة',
  'New reports': 'بلاغات جديدة',
  'Returned to owners': 'رجعت لأصحابها',
  'Reports this week': 'بلاغات هذا الأسبوع',
  'Reports — last 30 days': 'البلاغات — آخر 30 يومًا',
  'Lost and found reported per day': 'المفقود والمعثور عليه حسب اليوم',
  Period: 'الفترة',
  '7 days': '7 أيام',
  '30 days': '30 يومًا',
  'Latest reports': 'آخر البلاغات',
  'Search reports': 'ابحث في البلاغات',
  'View all': 'عرض الكل',
  Area: 'المنطقة',
  'Recovery rate': 'نسبة الاسترجاع',
  'Lost items that went back to their owners': 'الأغراض المفقودة التي رجعت لأصحابها',
  '{a} of {b} lost reports': '{a} من {b} بلاغ مفقود',
  '{n} pending requests': '{n} طلب معلّق',
  '{n} waiting for a decision': '{n} بانتظار قرار',
  'AI analysis': 'تحليل الذكاء الاصطناعي',
  'The photo matches the description': 'الصورة تطابق الوصف',
  'No brand': 'بدون علامة تجارية',
  'Reject this report?': 'رفض هذا البلاغ؟',
  'All requests': 'كل الطلبات',
  Accepted: 'مقبولة',
  'Handed over': 'تم التسليم',
  'Report or person': 'البلاغ أو الشخص',
  'No requests here.': 'لا توجد طلبات هنا.',
  to: 'إلى',
  Similar: 'تشابه',
  'AI opinion': 'رأي الذكاء الاصطناعي',
  'Close the newer one as duplicate': 'إغلاق الأحدث كمكرر',
  'Close the earlier one as duplicate': 'إغلاق الأقدم كمكرر',
  Score: 'الدرجة',
  '80% and above': '80% فأكثر',
  '50 to 79%': 'من 50 إلى 79%',
  'All matches': 'كل التطابقات',
  'Strong (80%+)': 'قوية (80% فأكثر)',
  'Possible (50–79%)': 'محتملة (50–79%)',
  'Both users get a notification': 'يصل إشعار للطرفين',
  'Shown without a notification': 'تظهر بدون إشعار',
  'Confirmed by users': 'أكّدها المستخدمون',
  'Users notified': 'تم الإشعار',
  'No notification': 'بدون إشعار',
  'Joined this month': 'انضموا هذا الشهر',
  Administrators: 'المشرفون',
  'Blocked accounts': 'حسابات محظورة',
  Today: 'اليوم',
  '{n}% vs last week': '{n}% عن الأسبوع الماضي',
  'Out of {n} lost reports': 'من {n} بلاغ مفقود',
  Flagged: 'محتوى مُبلّغ عنه',
  Duplicates: 'بلاغات مكررة',
  Language: 'اللغة',
  'The darker the tile, the more reports': 'كل ما كان اللون أغمق، البلاغات أكثر',
};
