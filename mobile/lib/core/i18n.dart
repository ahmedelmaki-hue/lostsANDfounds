import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'models.dart';

/// Minimal app translations. English text is the key; Arabic is looked up in
/// [_ar]. Arabic is the default language; the choice is saved on the device.
///
/// In widgets use `context.tr('English text')` — it registers a dependency on
/// the app locale, so the widget rebuilds when the language changes.
/// Placeholders: `context.tr('Hello {name}', {'name': n})`.
class I18n {
  static const supportedLocales = [Locale('ar'), Locale('en')];
  static const _prefKey = 'app_language';

  /// Current language code, kept in sync by [LocaleNotifier] for code without a BuildContext.
  static String lang = 'ar';
  static bool get isArabic => lang == 'ar';

  static Future<String> loadSaved() async {
    final prefs = await SharedPreferences.getInstance();
    lang = prefs.getString(_prefKey) ?? 'ar';
    return lang;
  }

  static Future<void> save(String code) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_prefKey, code);
  }
}

/// Translates [en] into the current language (for code without a BuildContext).
String tr(String en, [Map<String, Object?>? args]) {
  var s = I18n.isArabic ? (_ar[en] ?? en) : en;
  args?.forEach((k, v) => s = s.replaceAll('{$k}', '${v ?? ''}'));
  return s;
}

extension TrContext on BuildContext {
  String tr(String en, [Map<String, Object?>? args]) {
    Localizations.localeOf(this); // rebuild this widget when the language changes
    return _trGlobal(en, args);
  }

  bool get isArabic => Localizations.localeOf(this).languageCode == 'ar';

  /// Date formatted for the current language, e.g. "26 Nov 2026" / "26 نوفمبر 2026".
  String fmtDate(DateTime d, [String pattern = 'd MMM yyyy']) =>
      DateFormat(pattern, Localizations.localeOf(this).languageCode).format(d);

  /// City names are stored in English; show them in the current language.
  String city(String? c) => c == null ? '' : (isArabic ? (cityNamesAr[c] ?? c) : c);

  /// Category name in the current language.
  String category(Category c) => isArabic ? c.nameAr : c.nameEn;
}

const _trGlobal = tr;

class LocaleNotifier extends Notifier<Locale> {
  @override
  Locale build() => Locale(I18n.lang);

  void set(String code) {
    I18n.lang = code;
    I18n.save(code);
    state = Locale(code);
  }

  void toggle() => set(state.languageCode == 'ar' ? 'en' : 'ar');
}

final localeProvider = NotifierProvider<LocaleNotifier, Locale>(LocaleNotifier.new);

const cityNamesAr = {
  'Tripoli': 'طرابلس',
  'Benghazi': 'بنغازي',
  'Misrata': 'مصراتة',
  'Zawiya': 'الزاوية',
  'Bayda': 'البيضاء',
  'Gharyan': 'غريان',
  'Tobruk': 'طبرق',
  'Ajdabiya': 'أجدابيا',
  'Zliten': 'زليتن',
  'Sabha': 'سبها',
  'Sirte': 'سرت',
  'Khoms': 'الخمس',
  'Derna': 'درنة',
  'Sabratha': 'صبراتة',
  'Zuwara': 'زوارة',
  'Marj': 'المرج',
  'Bani Walid': 'بني وليد',
  'Tarhuna': 'ترهونة',
  'Ghat': 'غات',
  'Kufra': 'الكفرة',
};

const _ar = <String, String>{
  // General
  'Lost & Found': 'المفقودات',
  'Lost & Found Libya': 'المفقودات ليبيا',
  'Report what you lost or found, and let smart matching reunite items with their owners.':
      'أبلغ عمّا فقدته أو وجدته، ودع المطابقة الذكية تعيد الأغراض إلى أصحابها.',
  'Retry': 'إعادة المحاولة',
  'Cancel': 'إلغاء',
  'Save': 'حفظ',
  'Send': 'إرسال',
  'Delete': 'حذف',
  'Continue': 'متابعة',
  'Edit': 'تعديل',
  'Done': 'تم',
  'Any': 'الكل',
  'User': 'مستخدم',
  'Item': 'غرض',
  'Chat': 'محادثة',
  'Language': 'اللغة',
  'English': 'English',
  'App not configured.\nCopy config.example.json to config.json, fill it in, and rebuild the app.':
      'التطبيق غير مهيأ.\nانسخ config.example.json إلى config.json واملأه، ثم أعد بناء التطبيق.',
  'Could not reach the server.\n{error}': 'تعذّر الاتصال بالخادم.\n{error}',
  'Sign out': 'تسجيل الخروج',

  // API / network
  'Network error. Check your connection and try again.': 'خطأ في الشبكة. تحقّق من الاتصال وحاول مجددًا.',
  'The server took too long to respond.': 'استغرق الخادم وقتًا طويلًا للرد.',
  'Photo upload failed: {error}': 'فشل رفع الصورة: {error}',
  '(deleted report)': '(بلاغ محذوف)',

  // Type & status
  'LOST': 'مفقود',
  'FOUND': 'معثور عليه',
  'Lost': 'مفقود',
  'Found': 'معثور عليه',
  'All': 'الكل',
  'Pending review': 'قيد المراجعة',
  'Published': 'منشور',
  'Rejected': 'مرفوض',
  'Matched': 'تمت المطابقة',
  'Returned': 'تمت الإعادة',
  'Closed': 'مغلق',
  'Suggested': 'مقترح',
  'Confirmed': 'مؤكد',
  'Dismissed': 'مستبعد',
  'Cancelled': 'ملغى',
  'Approved': 'مقبول',
  'Pending': 'قيد الانتظار',

  // Login & profile setup
  'Enter a valid phone number, e.g. 091 234 5678': 'أدخل رقم هاتف صحيحًا، مثال: 091 234 5678',
  'Phone number': 'رقم الهاتف',
  'Sending…': 'جارٍ الإرسال…',
  'Send verification code': 'إرسال رمز التحقق',
  'Enter the 6-digit code sent to {phone}': 'أدخل الرمز المكوّن من 6 أرقام المرسل إلى {phone}',
  'Verifying…': 'جارٍ التحقق…',
  'Verify': 'تحقّق',
  'Change number': 'تغيير الرقم',
  'Your phone number is used only to verify your account. It is never shown to other users.':
      'يُستخدم رقم هاتفك للتحقق من حسابك فقط، ولا يظهر أبدًا للمستخدمين الآخرين.',
  'Please enter your name': 'يرجى إدخال اسمك',
  'Complete your profile': 'أكمل ملفك الشخصي',
  'This name is shown to people you talk to about an item. Your phone number stays private.':
      'يظهر هذا الاسم للأشخاص الذين تتواصل معهم بشأن غرض ما. يبقى رقم هاتفك خاصًا.',
  'Display name': 'الاسم المعروض',
  'City': 'المدينة',

  // Home
  'I lost something': 'فقدتُ شيئًا',
  'Publish a lost item report': 'انشر بلاغًا عن غرض مفقود',
  'I found something': 'وجدتُ شيئًا',
  'Help the owner get it back': 'ساعد صاحبه على استعادته',
  'Report': 'بلاغ',
  'Browse': 'تصفّح',
  'Map': 'الخريطة',
  'My reports': 'بلاغاتي',
  'Messages': 'الرسائل',
  'Profile': 'الملف الشخصي',

  // Browse
  'Notifications': 'الإشعارات',
  'Search items…': 'ابحث عن الأغراض…',
  'Smart search': 'البحث الذكي',
  'Describe what you lost or add a photo — AI suggests the closest found items':
      'صِف ما فقدته أو أضف صورة — يقترح الذكاء الاصطناعي أقرب الأغراض المعثور عليها',
  'Any city': 'كل المدن',
  'Any category': 'كل الفئات',
  'No reports match your filters.': 'لا توجد بلاغات تطابق عوامل التصفية.',

  // Report detail
  'Report as suspicious': 'الإبلاغ كمحتوى مشبوه',
  'Lost on {date}': 'فُقد بتاريخ {date}',
  'Found on {date}': 'عُثر عليه بتاريخ {date}',
  'Posted by {name}': 'نشره {name}',
  'you': 'أنت',
  'Colour: {color}': 'اللون: {color}',
  'Brand: {brand}': 'العلامة التجارية: {brand}',
  'Waiting for review by an administrator. Matching starts once it is published.':
      'بانتظار مراجعة المشرف. تبدأ المطابقة بعد النشر.',
  'Not approved: {reason}': 'لم تتم الموافقة: {reason}',
  'no reason given': 'لم يُذكر سبب',
  'Your private verification detail: {secret}': 'تفصيل التحقق الخاص بك: {secret}',
  'Possible matches': 'تطابقات محتملة',
  'Suggested by AI. Review each one yourself — you decide whether it is your item.':
      'مقترحة بواسطة الذكاء الاصطناعي. راجع كل واحدة بنفسك — أنت من يقرر إن كان الغرض لك.',
  'No matches yet. We will notify you as soon as one is found.': 'لا توجد تطابقات بعد. سنُعلمك فور العثور على واحدة.',
  'Close report': 'إغلاق البلاغ',
  'Delete report?': 'حذف البلاغ؟',
  'This removes the report and its photos permanently.': 'سيؤدي هذا إلى حذف البلاغ وصوره نهائيًا.',
  'This item has already been returned or the report was closed.': 'تمت إعادة هذا الغرض أو أُغلق البلاغ.',
  'This is mine — verify ownership': 'هذا لي — تحقّق من الملكية',
  'I found this — contact the owner': 'وجدتُ هذا — تواصل مع صاحبه',
  'Message the finder': 'راسل من وجده',
  'Phone numbers are never shared. Meet in a public place for the handover.':
      'لا تتم مشاركة أرقام الهواتف أبدًا. التقوا في مكان عام للتسليم.',
  'Verify ownership': 'التحقق من الملكية',
  'Describe a detail only the owner would know (contents, marks, lock-screen picture…). The finder will compare it with what they recorded.':
      'صِف تفصيلًا لا يعرفه إلا المالك (المحتويات، العلامات، صورة شاشة القفل…). سيقارنه من وجد الغرض بما سجّله.',
  'Your answer': 'إجابتك',
  'Send claim': 'إرسال المطالبة',
  'Claim sent. You will be notified when the finder responds.': 'أُرسلت المطالبة. ستصلك إشعار عند رد من وجد الغرض.',
  'Report this post': 'الإبلاغ عن هذا المنشور',
  'Why is it suspicious, fake or abusive?': 'لماذا هو مشبوه أو مزيّف أو مسيء؟',
  'Thank you. An administrator will review it.': 'شكرًا لك. سيراجعه أحد المشرفين.',
  'AI summary': 'ملخص الذكاء الاصطناعي',
  'match': 'تطابق',
  '{km} km apart': 'المسافة {km} كم',
  '{days} day(s) between reports': '{days} يوم بين البلاغين',
  'Not mine': 'ليس لي',
  'Contact': 'تواصل',

  // Report form
  'Camera': 'الكاميرا',
  'Gallery': 'المعرض',
  'Sensitive document': 'وثيقة حساسة',
  'Photos of ID cards or passports can expose personal data. We recommend removing the photo and describing the document in words instead. Continue anyway?':
      'قد تكشف صور بطاقات الهوية أو جوازات السفر بيانات شخصية. ننصح بحذف الصورة ووصف الوثيقة بالكلمات بدلًا من ذلك. هل تريد المتابعة رغم ذلك؟',
  'Uploading photo {i}/{n}…': 'جارٍ رفع الصورة {i}/{n}…',
  'Publishing…': 'جارٍ النشر…',
  'Report submitted. It will be published after review, and AI matching will start automatically.':
      'تم إرسال البلاغ. سيُنشر بعد المراجعة، وستبدأ المطابقة بالذكاء الاصطناعي تلقائيًا.',
  'Report a lost item': 'الإبلاغ عن غرض مفقود',
  'Report a found item': 'الإبلاغ عن غرض معثور عليه',
  'Add photo': 'إضافة صورة',
  'Title *': 'العنوان *',
  'e.g. Black leather wallet': 'مثال: محفظة جلدية سوداء',
  'At least 3 characters': '3 أحرف على الأقل',
  'Category *': 'الفئة *',
  'Category': 'الفئة',
  'Choose a category': 'اختر فئة',
  'Could not load categories: {error}': 'تعذّر تحميل الفئات: {error}',
  'Description': 'الوصف',
  'Appearance, stickers, case, where exactly…': 'الشكل، الملصقات، الغطاء، المكان بالتحديد…',
  'Colour': 'اللون',
  'Brand': 'العلامة التجارية',
  'Date lost': 'تاريخ الفقدان',
  'Date found': 'تاريخ العثور',
  'City *': 'المدينة *',
  'Choose a city': 'اختر مدينة',
  'Place': 'المكان',
  'e.g. University cafeteria': 'مثال: مقصف الجامعة',
  'Set location on the map': 'حدّد الموقع على الخريطة',
  'Ownership verification (private)': 'التحقق من الملكية (خاص)',
  'Write a detail only the real owner would know (e.g. what is inside, the lock-screen picture). It is never shown publicly or sent to the AI.':
      'اكتب تفصيلًا لا يعرفه إلا المالك الحقيقي (مثل المحتويات أو صورة شاشة القفل). لا يُعرض علنًا ولا يُرسل إلى الذكاء الاصطناعي.',
  'Confidential detail': 'تفصيل سري',
  'Required for found items': 'مطلوب للأغراض المعثور عليها',
  'Publish report': 'نشر البلاغ',

  // Location picker & map
  'Location unavailable. Tap the map instead.': 'الموقع غير متاح. انقر على الخريطة بدلًا من ذلك.',
  'Choose location': 'اختر الموقع',
  'Tap the map where the item was lost / found.': 'انقر على الخريطة حيث فُقد الغرض أو عُثر عليه.',
  'Pin placed. Tap again to move it.': 'تم وضع الدبوس. انقر مجددًا لتحريكه.',
  'Use my location': 'استخدم موقعي',
  'My location': 'موقعي',
  'OpenStreetMap contributors': 'مساهمو OpenStreetMap',

  // Smart search
  'Describe the item or add a photo': 'صِف الغرض أو أضف صورة',
  'New search': 'بحث جديد',
  'Describe what you lost': 'صِف ما فقدته',
  'e.g. Black Samsung phone with a green case, lost near the university':
      'مثال: تلفون سامسونج أسود بجراب أخضر، ضاع قرب الجامعة',
  'Add a photo (optional)': 'أضف صورة (اختياري)',
  'Change photo': 'تغيير الصورة',
  'Find similar found items': 'ابحث عن أغراض مشابهة معثور عليها',
  'AI is unavailable right now — showing keyword matches.': 'الذكاء الاصطناعي غير متاح حاليًا — نعرض نتائج حسب الكلمات المفتاحية.',
  'No similar found items yet.\nPublish a lost report so we can notify you automatically.':
      'لا توجد أغراض مشابهة بعد.\nانشر بلاغ فقدان لنُعلمك تلقائيًا.',
  'Closest found items': 'أقرب الأغراض المعثور عليها',
  'Suggestions only — open a report and decide yourself whether to contact the finder.':
      'مجرد اقتراحات — افتح البلاغ وقرّر بنفسك إن كنت ستتواصل مع من وجده.',
  "I don't know": 'لا أعرف',
  'Or type your answer': 'أو اكتب إجابتك',

  // Chat & conversations
  'For your safety, phone numbers are hidden. Arrange the handover in a public place.':
      'لسلامتك، أرقام الهواتف مخفية. رتّبوا التسليم في مكان عام.',
  'Message': 'رسالة',
  'No conversations yet.\nContact a finder or owner from a report.': 'لا توجد محادثات بعد.\nتواصل مع من وجد الغرض أو صاحبه من خلال البلاغ.',
  'No messages yet': 'لا توجد رسائل بعد',

  // Claims
  'Ownership claims': 'مطالبات الملكية',
  'On items I found': 'على أغراض وجدتها',
  'My claims': 'مطالباتي',
  'Nobody has claimed your found items yet.': 'لم يطالب أحد بالأغراض التي وجدتها بعد.',
  'You have not claimed any item.': 'لم تطالب بأي غرض.',
  'Claimed by {name}': 'طالب به {name}',
  'Answer: {answer}': 'الإجابة: {answer}',
  'Your verification detail: {secret}': 'تفصيل التحقق الخاص بك: {secret}',
  'Note: {note}': 'ملاحظة: {note}',
  'Answer matches — accept': 'الإجابة مطابقة — قبول',
  'The answer did not match the item': 'الإجابة لا تطابق الغرض',
  'Reject': 'رفض',
  'Mark as returned': 'تحديد كمُعاد',
  'Cancel claim': 'إلغاء المطالبة',
  'Claims': 'المطالبات',

  // My reports & notifications
  'You have no reports yet.\nTap “Report” to publish a lost or found item.':
      'ليس لديك بلاغات بعد.\nاضغط «بلاغ» لنشر غرض مفقود أو معثور عليه.',
  'Mark all read': 'تحديد الكل كمقروء',
  'No notifications yet.': 'لا توجد إشعارات بعد.',

  // Profile
  'Edit profile': 'تعديل الملف الشخصي',
  'Your account is blocked. You can browse, but not publish or message.':
      'حسابك محظور. يمكنك التصفح، لكن لا يمكنك النشر أو المراسلة.',
  'Privacy': 'الخصوصية',
  'Your phone number is never shown to other users. Photos are analysed by an AI model to suggest matches; photos of identity documents are not sent to the AI. Final decisions are always made by people.':
      'لا يظهر رقم هاتفك أبدًا للمستخدمين الآخرين. تُحلَّل الصور بنموذج ذكاء اصطناعي لاقتراح التطابقات، ولا تُرسل صور وثائق الهوية إليه. القرارات النهائية يتخذها الأشخاص دائمًا.',

  // Design refresh — shared states
  'Loading…': 'جارٍ التحميل…',
  'Something went wrong': 'حدث خطأ ما',
  'Clear': 'مسح',
  'Change': 'تغيير',
  'Nothing here yet': 'لا شيء هنا بعد',

  // Browse & navigation
  'Find it. Return it.': 'اعثر عليه. أعِده.',
  'New report': 'بلاغ جديد',
  'What would you like to report?': 'ما الذي تريد الإبلاغ عنه؟',

  // Sign in & profile
  'Sign in with your phone': 'سجّل الدخول برقم هاتفك',
  'We will send you a one-time verification code.': 'سنرسل إليك رمز تحقق لمرة واحدة.',
  'Check your messages': 'تحقق من رسائلك',
  'Welcome! Tell us a little about you': 'أهلًا بك! أخبرنا قليلًا عنك',
  'Activity': 'النشاط',
  'Settings': 'الإعدادات',
  'Are you sure you want to sign out?': 'هل تريد بالتأكيد تسجيل الخروج؟',

  // Lists
  'No reports yet': 'لا توجد بلاغات بعد',
  '{n} active · {total} total': '{n} نشط · {total} إجمالًا',
  'You are all caught up': 'لا جديد لديك',
  'No claims yet': 'لا توجد مطالبات بعد',
  "Claimant's answer": 'إجابة المطالِب',
  'Your verification detail': 'تفصيل التحقق الخاص بك',

  // Chat
  'Say hello': 'ابدأ بالتحية',
  'Start the conversation to arrange the handover.': 'ابدأ المحادثة لترتيب التسليم.',

  // Report form & detail
  'Photos': 'الصور',
  'Up to 5 photos. Clear photos improve AI matching.': 'حتى 5 صور. الصور الواضحة تحسّن المطابقة بالذكاء الاصطناعي.',
  'Remove photo': 'إزالة الصورة',
  'Item details': 'تفاصيل الغرض',
  'When & where': 'متى وأين',
  'Location': 'الموقع',
  'No close matches': 'لا توجد نتائج قريبة',
};
