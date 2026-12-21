/**
 * Notification texts in both app languages. Each notification is written in the
 * language the recipient chose in the app (profiles.language, see migration 0007).
 * Item titles, reasons and notes are user-written and stay as they were typed.
 */

export type Lang = 'ar' | 'en';
export const DEFAULT_LANG: Lang = 'ar';

/** Renders a notification's title and body in the given language. */
export type NotificationText = (lang: Lang) => { title: string; body: string };

/** Reads "ar" / "en" from a language value or an Accept-Language header ("en-US,en;q=0.9" -> "en"). */
export function parseLang(value: unknown): Lang | null {
  if (typeof value !== 'string') return null;
  const primary = value.split(',')[0]?.trim().split(/[-_;]/)[0]?.toLowerCase();
  return primary === 'ar' || primary === 'en' ? primary : null;
}

/** City names are stored in English (same list as the app). */
const CITY_AR: Record<string, string> = {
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

export function cityName(city: string, lang: Lang): string {
  return lang === 'ar' ? (CITY_AR[city] ?? city) : city;
}

const pick = <T>(lang: Lang, ar: T, en: T): T => (lang === 'ar' ? ar : en);

export const notificationText = {
  /** To the owner of a lost report when a found report may match it. */
  matchForLost: (p: { title: string; city: string | null; pct: number }): NotificationText => (lang) =>
    pick(
      lang,
      {
        title: 'تطابق محتمل لغرضك المفقود',
        body: `تم العثور على "${p.title}" ${p.city ? `في ${cityName(p.city, 'ar')} ` : ''}— نسبة التطابق ${p.pct}%. راجعه في التطبيق.`,
      },
      {
        title: 'Possible match for your lost item',
        body: `"${p.title}" was found ${p.city ? `in ${p.city} ` : ''}— ${p.pct}% match. Review it in the app.`,
      },
    ),

  /** To the finder when their found report may match a lost report. */
  matchForFound: (p: { title: string; pct: number }): NotificationText => (lang) =>
    pick(
      lang,
      {
        title: 'ربما يبحث أحدهم عن الغرض الذي وجدته',
        body: `بلاغك عن "${p.title}" قد يطابق بلاغ فقدان (${p.pct}%).`,
      },
      {
        title: 'Someone may be looking for the item you found',
        body: `Your found report "${p.title}" may match a lost report (${p.pct}%).`,
      },
    ),

  reportApproved: (p: { title: string }): NotificationText => (lang) =>
    pick(
      lang,
      { title: 'تم نشر بلاغك', body: `"${p.title}" ظاهر الآن ويجري البحث عن تطابقات له.` },
      { title: 'Your report is now published', body: `"${p.title}" is visible and is being matched.` },
    ),

  /** A moderator removed a photo that may show personal data. */
  photoRemoved: (p: { title: string }): NotificationText => (lang) =>
    pick(
      lang,
      { title: 'أُزيلت صورة من بلاغك', body: `"${p.title}": أزلنا صورة قد تُظهر بيانات شخصية، مثل بطاقة أو رقم، لحمايتك. بقية البلاغ كما هو.` },
      { title: 'A photo was removed from your report', body: `"${p.title}": we removed a photo that may show personal data, such as a card or a number, to protect you. The rest of the report is unchanged.` },
    ),

  reportRejected: (p: { title: string; reason: string }): NotificationText => (lang) =>
    pick(
      lang,
      { title: 'لم تتم الموافقة على بلاغك', body: `"${p.title}": ${p.reason}` },
      { title: 'Your report was not approved', body: `"${p.title}": ${p.reason}` },
    ),

  reportRemoved: (p: { title: string }): NotificationText => (lang) =>
    pick(
      lang,
      { title: 'تم حذف بلاغك', body: `تم حذف "${p.title}" من قبل المشرف بعد المراجعة.` },
      { title: 'Your report was removed', body: `"${p.title}" was removed by an administrator after review.` },
    ),

  /** To a finder: someone says the found item is theirs. */
  claimOwnership: (p: { title: string }): NotificationText => (lang) =>
    pick(
      lang,
      {
        title: 'شخص يقول إن الغرض الذي وجدته يخصه',
        body: `مستخدم يطالب بـ "${p.title}". قارن التفاصيل التي ذكرها بالغرض قبل القبول.`,
      },
      {
        title: 'Someone says the item you found is theirs',
        body: `A user claims "${p.title}". Compare their detail with the item before accepting.`,
      },
    ),

  /** To an owner: someone says they found the lost item. */
  claimFound: (p: { title: string }): NotificationText => (lang) =>
    pick(
      lang,
      {
        title: 'ربما وجد أحدهم غرضك',
        body: `مستخدم يقول إنه وجد "${p.title}". تحقق من وصفه قبل القبول.`,
      },
      {
        title: 'Someone may have found your item',
        body: `A user says they found "${p.title}". Check their description before accepting.`,
      },
    ),

  claimAccepted: (p: { title: string }): NotificationText => (lang) =>
    pick(
      lang,
      { title: 'تم قبول طلبك', body: `"${p.title}": المحادثة مفتوحة الآن. رتّب تسليماً آمناً في مكان عام.` },
      { title: 'Your request was accepted', body: `"${p.title}": the chat is open. Arrange a safe handover in a public place.` },
    ),

  claimRejected: (p: { title: string; ownership: boolean; note?: string | null }): NotificationText => (lang) =>
    pick(
      lang,
      {
        title: 'لم يتم قبول طلبك',
        body: `"${p.title}": ${p.ownership ? 'لم يتمكن من وجد الغرض من التحقق من ملكيتك' : 'لم يتعرف صاحب البلاغ على الغرض'}.${p.note ? ` ملاحظة: ${p.note}` : ''}`,
      },
      {
        title: 'Your request was not accepted',
        body: `"${p.title}": ${p.ownership ? 'the finder could not verify your ownership' : 'the owner did not recognise the item'}.${p.note ? ` Note: ${p.note}` : ''}`,
      },
    ),

  /** To someone whose pending request ended because the owner closed or deleted the report. */
  requestEnded: (p: { title: string; how: 'closed' | 'deleted' | 'duplicate' | 'removed' | 'returned' }): NotificationText => (lang) => {
    switch (p.how) {
      case 'duplicate':
        return pick(
          lang,
          { title: 'تم إغلاق البلاغ', body: `أغلقت الإدارة "${p.title}" لأنه مكرر لبلاغ آخر عن نفس الغرض، فأُلغي طلبك. يمكنك البحث عن البلاغ الآخر.` },
          { title: 'The report was closed', body: `The administrators closed "${p.title}" as a duplicate of another report of the same item, so your request was cancelled. You can look for the other report.` },
        );
      case 'removed':
        return pick(
          lang,
          { title: 'تمت إزالة البلاغ', body: `أزالت الإدارة "${p.title}"، فأُلغي طلبك.` },
          { title: 'The report was removed', body: `The administrators removed "${p.title}", so your request was cancelled.` },
        );
      case 'returned':
        return pick(
          lang,
          { title: 'انتهى الطلب', body: `"${p.title}": رجع الغرض إلى صاحبه، فانتهى طلبك.` },
          { title: 'The request has ended', body: `"${p.title}": the item was returned to its owner, so your request has ended.` },
        );
      default: {
        const deleted = p.how === 'deleted';
        return pick(
          lang,
          { title: deleted ? 'تم حذف البلاغ' : 'تم إغلاق البلاغ', body: `${deleted ? 'حذف' : 'أغلق'} صاحب "${p.title}" البلاغ، فأُلغي طلبك.` },
          { title: deleted ? 'The report was deleted' : 'The report was closed', body: `The owner ${deleted ? 'deleted' : 'closed'} "${p.title}", so your request was cancelled.` },
        );
      }
    }
  },

  /** An administrator closed this report as a duplicate of another report of the same item. */
  closedAsDuplicate: (p: { title: string }): NotificationText => (lang) =>
    pick(
      lang,
      { title: 'تم إغلاق بلاغ مكرر', body: `"${p.title}": يوجد بلاغ آخر عن نفس الغرض، فأُغلق هذا البلاغ لتجنب التكرار. شكراً لك.` },
      { title: 'A duplicate report was closed', body: `"${p.title}": another report describes the same item, so this one was closed to avoid duplicates. Thank you.` },
    ),

  /** A possible duplicate of a report whose item has just been handed over. */
  possibleDuplicateReturned: (p: { title: string; type: 'lost' | 'found' }): NotificationText => (lang) =>
    pick(
      lang,
      {
        title: 'ربما رجع الغرض لصاحبه',
        body:
          p.type === 'found'
            ? `"${p.title}": غرض يشبهه جداً سُلّم لصاحبه الآن. إذا كان نفس الغرض الذي وجدته، أغلق بلاغك.`
            : `"${p.title}": غرض يشبهه جداً رجع لصاحبه الآن. إذا كان غرضك واستلمته، أغلق بلاغك.`,
      },
      {
        title: 'The item may be back with its owner',
        body:
          p.type === 'found'
            ? `"${p.title}": a very similar item was just handed to its owner. If it is the item you found, close your report.`
            : `"${p.title}": a very similar item was just returned. If it is yours and you got it back, close your report.`,
      },
    ),

  /** An accepted request ended because the other side closed their report. */
  /** To the person who was blocked in a chat: only that the chat was closed, never who did what. */
  chatClosed: (p: { title: string }): NotificationText => (lang) =>
    pick(
      lang,
      { title: 'أُغلقت المحادثة', body: `"${p.title}": أُغلقت المحادثة وانتهى الطلب. المحادثة الآن للقراءة فقط.` },
      { title: 'The chat was closed', body: `"${p.title}": the chat was closed and the request has ended. The chat is now read-only.` },
    ),
  acceptedRequestEnded: (p: { title: string; reason: string | null; theirs?: boolean }): NotificationText => (lang) => {
    // The account was blocked. `theirs`: the recipient's own report goes on.
    if (p.reason === 'blocked')
      return pick(
        lang,
        { title: 'انتهى الطلب', body: `"${p.title}": أوقفت الإدارة حساب الطرف الآخر، فانتهى الطلب. المحادثة الآن للقراءة فقط.${p.theirs ? ' بلاغك ما زال منشوراً.' : ''}` },
        { title: 'The request has ended', body: `"${p.title}": the administrators stopped the other person's account, so the request has ended. The chat is now read-only.${p.theirs ? ' Your report is still published.' : ''}` },
      );
    if (p.reason === 'removed')
      return pick(
        lang,
        { title: 'انتهى الطلب', body: `"${p.title}": أزالت الإدارة بلاغ الطرف الآخر. المحادثة الآن للقراءة فقط.` },
        { title: 'The request has ended', body: `"${p.title}": the administrators removed the other person's report. The chat is now read-only.` },
      );
    const ar: Record<string, string> = {
      found_myself: ' لأنه وجد الغرض بنفسه',
      returned_outside: ' لأن الغرض رجع لصاحبه خارج التطبيق',
      not_needed: ' لأنه لم يعد يحتاجه',
    };
    const en: Record<string, string> = {
      found_myself: ' because they found the item themselves',
      returned_outside: ' because the item was returned outside the app',
      not_needed: ' because they no longer need it',
    };
    return pick(
      lang,
      { title: 'انتهى الطلب', body: `"${p.title}": أغلق الطرف الآخر بلاغه${ar[p.reason ?? ''] ?? ''}. المحادثة الآن للقراءة فقط.` },
      { title: 'The request has ended', body: `"${p.title}": the other person closed their report${en[p.reason ?? ''] ?? ''}. The chat is now read-only.` },
    );
  },

  /**
   * To someone with an accepted request when the item was handed over in another one.
   * `theirs`: [title] is the recipient's own report, which stays published; the other person's
   * item (a lost or a found one, `type`) is settled with somebody else.
   */
  requestEndedByHandover: (p: { title: string; theirs: boolean; type: 'lost' | 'found' }): NotificationText => (lang) => {
    if (!p.theirs)
      return pick(
        lang,
        { title: 'انتهى الطلب', body: `"${p.title}": رجع الغرض إلى صاحبه، فانتهى الطلب. المحادثة الآن للقراءة فقط.` },
        { title: 'The request has ended', body: `"${p.title}": the item was returned to its owner, so the request has ended. The chat is now read-only.` },
      );
    const lost = p.type === 'lost';
    return pick(
      lang,
      {
        title: 'انتهى الطلب',
        body: `"${p.title}": ${lost ? 'استلم الطرف الآخر غرضه من شخص آخر' : 'سلّم الطرف الآخر الغرض الذي وجده لشخص آخر'}، فانتهى الطلب. بلاغك ما زال منشوراً.`,
      },
      {
        title: 'The request has ended',
        body: `"${p.title}": the other person ${lost ? 'got their item back from somebody else' : 'handed the item they found to somebody else'}, so the request has ended. Your report is still published.`,
      },
    );
  },

  /** New chat message; the body is the (already masked) message itself. */
  message: (p: { sender: string | null; text: string }): NotificationText => (lang) =>
    pick(
      lang,
      { title: `رسالة جديدة من ${p.sender ?? 'مستخدم'}`, body: p.text },
      { title: `New message from ${p.sender ?? 'a user'}`, body: p.text },
    ),
};
