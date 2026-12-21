import type { Lang } from '../services/notificationText.js';

/**
 * Every message the API can answer with, in Arabic. The app asks in Arabic (Accept-Language: ar), and
 * an app that does not know a message would show it in English, often at the worst moment ("your
 * account has been blocked"). test/errorText.test.ts fails when a message has no Arabic here.
 */
const AR: Record<string, string> = {
  'A manager can only be changed with the script.': 'لا يُغيَّر المدير إلا بالسكربت.',
  'A photo was not uploaded. Choose it again.': 'لم تُرفع إحدى الصور. اخترها من جديد.',
  'A reason is required when rejecting': 'اكتب سبب الرفض',
  'A returned item stays on record and cannot be deleted.': 'الغرض الذي تم تسليمه يبقى في السجل ولا يمكن حذفه.',
  'Administrator access required': 'يلزم صلاحية مشرف',
  'Another code is being checked. Try again.': 'يجري التحقق من رمز آخر الآن. حاول مرة أخرى.',
  'Authentication required': 'سجّل الدخول أولاً.',
  'Change your own password from the account menu.': 'غيّر كلمة مرورك من قائمة الحساب.',
  'Change your temporary password first.': 'غيّر كلمة المرور المؤقتة أولاً.',
  'Choose a password different from the current one.': 'اختر كلمة مرور مختلفة عن الحالية.',
  'Blocking is not available yet. Try again later.': 'الحظر غير متاح بعد. حاول لاحقاً.',
  'Conversation not found': 'المحادثة غير موجودة',
  'Could not send the SMS. Please try again.': 'تعذّر إرسال الرسالة النصية. حاول مرة أخرى.',
  'Daily report limit reached. Please try again tomorrow.': 'وصلت إلى حد البلاغات اليومي. حاول غداً.',
  'Describe the item or attach a photo': 'صف الغرض أو أرفق صورة',
  'Describe the problem.': 'صف المشكلة.',
  'Enter the 6-digit code.': 'أدخل الرمز المكوّن من 6 أرقام.',
  'Internal server error': 'حدث خطأ في الخادم. حاول بعد قليل.',
  'Invalid linked report': 'البلاغ المرفق غير صالح',
  'Invalid match': 'التطابق غير صالح',
  'Invalid or expired session': 'انتهت الجلسة. سجّل الدخول من جديد.',
  'Invalid photo path': 'الصورة غير صالحة. اخترها من جديد.',
  'Not allowed': 'غير مسموح.',
  'Not found': 'غير موجود.',
  'Only a closed report can be reopened.': 'يمكن إعادة فتح البلاغ المغلق فقط.',
  'Only a manager can do this.': 'هذا للمدير فقط.',
  'Only a pending or rejected report can be approved.': 'يُقبل البلاغ قيد المراجعة أو المرفوض فقط.',
  'Only the owner of the report can answer this request': 'صاحب البلاغ وحده يرد على هذا الطلب',
  'Only the person handing over the item confirms the handover': 'من يسلّم الغرض هو من يؤكد التسليم',
  'Only the person receiving the item shows the code': 'من يستلم الغرض هو من يعرض الرمز',
  'Photos are not allowed for documents or cash. Describe the item in words.': 'لا تُرفق صور للوثائق أو النقود. صف الغرض بالكلمات.',
  'Remove this account from the staff instead.': 'احذف هذا الحساب من الموظفين بدلاً من ذلك.',
  'Report not available': 'البلاغ غير متاح',
  'Report not found': 'البلاغ غير موجود',
  'Request not found': 'الطلب غير موجود',
  'Sign-in is temporarily unavailable. Try again in a minute.': 'الدخول غير متاح مؤقتاً. حاول بعد دقيقة.',
  'Smart search is temporarily unavailable. Please use the normal search.': 'البحث الذكي غير متاح مؤقتاً. استعمل البحث العادي.',
  'The code has expired. Ask the owner to open the handover code again.': 'انتهت صلاحية الرمز. اطلب من صاحب الغرض فتح رمز التسليم من جديد.',
  'The current password is wrong.': 'كلمة المرور الحالية غير صحيحة.',
  'The item was already handed over': 'تم تسليم الغرض مسبقاً',
  'The item was handed over. This chat is now read-only.': 'تم تسليم الغرض. المحادثة الآن للقراءة فقط.',
  'The owner changed this report while you were reading it. Read it again before approving.': 'غيّر صاحب البلاغ النص وأنت تقرؤه. اقرأه من جديد قبل القبول.',
  'The password is too long.': 'كلمة المرور طويلة جداً.',
  'The password must not contain the username.': 'يجب ألا تحتوي كلمة المرور على اسم المستخدم.',
  'The password needs at least 8 characters.': 'كلمة المرور 8 أحرف على الأقل.',
  'The report to close must be one of the pair': 'البلاغ المراد إغلاقه يجب أن يكون أحد البلاغين',
  'The service currently covers Tripoli only. Choose a location in Tripoli.': 'الخدمة متاحة حالياً في طرابلس فقط. اختر موقعاً داخل طرابلس.',
  'The username is 3 to 30 English letters or digits and starts with a letter.': 'اسم المستخدم من 3 إلى 30 حرفاً إنجليزياً أو رقماً، ويبدأ بحرف.',
  'This account has been stopped. Ask the manager.': 'تم إيقاف هذا الحساب. راجع المدير.',
  'This account has no dashboard username.': 'هذا الحساب ليس له اسم مستخدم في لوحة الإدارة.',
  'This code belongs to another request.': 'هذا الرمز لطلب آخر.',
  'This item was already returned.': 'تم تسليم هذا الغرض مسبقاً.',
  'This item was returned to its owner. The report stays on record and cannot be changed.': 'رجع هذا الغرض لصاحبه. يبقى البلاغ في السجل ولا يمكن تغييره.',
  'This password is too easy to guess.': 'كلمة المرور هذه سهلة التخمين.',
  'This report can no longer be edited.': 'لم يعد بالإمكان تعديل هذا البلاغ.',
  'This report changed a moment ago. Open it again.': 'تغيّر هذا البلاغ قبل لحظات. افتحه من جديد.',
  'A name cannot contain a phone number.': 'لا يمكن أن يحتوي الاسم على رقم هاتف.',
  'This name is reserved for the service. Use your own name.': 'هذا الاسم محجوز للخدمة. اكتب اسمك الحقيقي.',
  'This report was flagged and the administrators are looking at it. It cannot be deleted now; you can close it.': 'وصلت للإدارة شكوى على هذا البلاغ وهي تراجعها، فلا يمكن حذفه الآن. يمكنك إغلاقه.',
  'This photo is not in the report.': 'هذه الصورة ليست في البلاغ.',
  'This report has an accepted request, so it can no longer be edited.': 'على هذا البلاغ طلب مقبول، فلم يعد بالإمكان تعديله.',
  'This report has an accepted request. Close the other report instead.': 'على هذا البلاغ طلب مقبول. أغلق البلاغ الآخر بدلاً منه.',
  'This report has an accepted request and a chat. Close it instead of deleting it.': 'على هذا البلاغ طلب مقبول ومحادثة. أغلقه بدلاً من حذفه.',
  'This report has a chat on record and cannot be deleted. Reject it instead: that hides it.': 'لهذا البلاغ محادثة في السجل ولا يمكن حذفه. ارفضه بدلاً من ذلك: هكذا يختفي.',
  'This report is no longer open': 'هذا البلاغ لم يعد مفتوحاً',
  'This report was closed as a duplicate of another report of the same item. It cannot be reopened.': 'أُغلق هذا البلاغ لأنه مكرر لبلاغ آخر عن نفس الغرض، ولا يمكن إعادة فتحه.',
  'This chat is closed.': 'أُغلقت هذه المحادثة.',
  'You blocked this person. Unblock them from your profile to send a request.': 'لقد حظرت هذا الشخص. ألغِ الحظر من ملفك الشخصي لترسل طلباً.',
  'You cannot send a request on this report.': 'لا يمكنك إرسال طلب على هذا البلاغ.',
  'This request has ended. This chat is now read-only.': 'انتهى هذا الطلب. المحادثة الآن للقراءة فقط.',
  'This username is already taken.': 'اسم المستخدم هذا مستعمل.',
  'Too many attempts. Try again in a few minutes.': 'محاولات كثيرة. حاول بعد بضع دقائق.',
  'Too many tries. Wait a few minutes.': 'محاولات كثيرة. انتظر بضع دقائق.',
  'Too many wrong codes. A new code can be shown in 10 minutes.': 'أُدخل رمز خاطئ عدة مرات. يمكن عرض رمز جديد بعد 10 دقائق.',
  'Too many wrong codes. Ask the owner to open the handover code again.': 'محاولات خاطئة كثيرة. اطلب من صاحب الغرض فتح رمز التسليم من جديد.',
  'Too many wrong passwords. Try again in 15 minutes.': 'كلمات مرور خاطئة كثيرة. حاول بعد 15 دقيقة.',
  'Unknown category': 'فئة غير معروفة',
  'Update the app: the handover is now confirmed with the handover code in the chat.': 'حدّث التطبيق: صار التسليم يتم برمز التسليم داخل المحادثة.',
  'Validation failed': 'بعض البيانات غير صحيحة',
  'Wrong username or password.': 'اسم المستخدم أو كلمة المرور غير صحيحة.',
  'You already reported this post': 'لقد أبلغت عن هذا المنشور من قبل',
  'You already reported this user.': 'لقد أبلغت عن هذا المستخدم من قبل.',
  'You cannot block or demote yourself': 'لا يمكنك حظر نفسك أو إزالة صلاحياتك',
  'You cannot message yourself': 'لا يمكنك مراسلة نفسك',
  'You cannot send a request on your own report': 'لا يمكنك إرسال طلب على بلاغك',
  'Your account has been blocked by an administrator': 'تم حظر حسابك من الإدارة',
  'event_date cannot be in the future': 'لا يمكن أن يكون التاريخ في المستقبل',
  'lat and lng must be given together': 'الموقع ناقص. اختره من الخريطة من جديد.',
};

const STATUS_AR: Record<string, string> = {
  pending: 'بانتظار الرد',
  approved: 'مقبول',
  rejected: 'مرفوض',
  returned: 'تم التسليم',
  cancelled: 'ملغى',
  open: 'مفتوح',
  confirmed: 'مؤكد',
  dismissed: 'مرفوض',
};

/** Messages with something in them that changes. */
const PATTERNS: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^Wrong code\. (\d+) tries left\.$/, (m) => `رمز خاطئ. متبقٍ ${m[1]} محاولات.`],
  [/^Request is already (\w+)$/, (m) => `الطلب ${STATUS_AR[m[1]] ?? m[1]} مسبقاً`],
  [/^Already (\w+)$/, (m) => `${STATUS_AR[m[1]] ?? m[1]} مسبقاً`],
];

/** The message in the language asked for. Unknown messages, and English, stay as they are. */
export function errorText(message: string, lang: Lang | null): string {
  if (lang !== 'ar') return message;
  if (AR[message]) return AR[message];
  for (const [re, say] of PATTERNS) {
    const m = message.match(re);
    if (m) return say(m);
  }
  return message;
}

/** For the test: every message that has Arabic. */
export const knownMessages = () => Object.keys(AR);
