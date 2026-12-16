import { describe, expect, it } from 'vitest';
import { cityName, notificationText, parseLang } from '../src/services/notificationText.js';

describe('parseLang', () => {
  it('reads the bare codes the app sends', () => {
    expect(parseLang('ar')).toBe('ar');
    expect(parseLang('en')).toBe('en');
  });
  it('reads the primary language of a browser header', () => {
    expect(parseLang('en-US,en;q=0.9')).toBe('en');
    expect(parseLang('ar-LY')).toBe('ar');
  });
  it('rejects anything else', () => {
    expect(parseLang('fr')).toBeNull();
    expect(parseLang(undefined)).toBeNull();
    expect(parseLang(42)).toBeNull();
  });
});

describe('notificationText', () => {
  it('writes the same notification in Arabic and English', () => {
    const text = notificationText.claimAccepted({ title: 'محفظة سوداء' });
    expect(text('ar').title).toBe('تم قبول طلبك');
    expect(text('en').title).toBe('Your request was accepted');
    // The item title is user-written and kept as typed in both languages.
    expect(text('ar').body).toContain('محفظة سوداء');
    expect(text('en').body).toContain('محفظة سوداء');
  });

  it('translates the city for Arabic and keeps it for English', () => {
    const text = notificationText.matchForLost({ title: 'Black wallet', city: 'Tripoli', pct: 92 });
    expect(text('ar').body).toContain('في طرابلس');
    expect(text('ar').body).toContain('92%');
    expect(text('en').body).toContain('in Tripoli');
  });

  it('leaves out the city when the report has none', () => {
    const text = notificationText.matchForLost({ title: 'Keys', city: null, pct: 70 });
    expect(text('ar').body).toBe('تم العثور على "Keys" — نسبة التطابق 70%. راجعه في التطبيق.');
    expect(text('en').body).toBe('"Keys" was found — 70% match. Review it in the app.');
  });

  it('adds the decision note only when there is one', () => {
    const withNote = notificationText.claimRejected({ title: 'Phone', ownership: true, note: 'wrong colour' });
    const without = notificationText.claimRejected({ title: 'Phone', ownership: false, note: null });
    expect(withNote('ar').body).toContain('ملاحظة: wrong colour');
    expect(withNote('en').body).toContain('Note: wrong colour');
    expect(without('ar').body).not.toContain('ملاحظة');
    expect(without('en').body).toContain('the owner did not recognise the item');
  });

  it('uses a fallback sender name for chat messages', () => {
    const text = notificationText.message({ sender: null, text: 'السلام عليكم' });
    expect(text('ar').title).toBe('رسالة جديدة من مستخدم');
    expect(text('en').title).toBe('New message from a user');
    expect(text('ar').body).toBe('السلام عليكم');
  });

  it('keeps unknown city names unchanged', () => {
    expect(cityName('Atlantis', 'ar')).toBe('Atlantis');
    expect(cityName('Benghazi', 'ar')).toBe('بنغازي');
  });
});

describe('accepted request ended by a closed report', () => {
  it('says why and that the chat is read-only', () => {
    const ar = notificationText.acceptedRequestEnded({ title: 'محفظة', reason: 'found_myself' })('ar');
    expect(ar.title).toBe('انتهى الطلب');
    expect(ar.body).toContain('وجد الغرض بنفسه');
    expect(ar.body).toContain('للقراءة فقط');
    const en = notificationText.acceptedRequestEnded({ title: 'Wallet', reason: null })('en');
    expect(en.body).toBe('"Wallet": the other person closed their report. The chat is now read-only.');
  });
});

describe('request ended by a duplicate closed by an administrator', () => {
  it('says the administrators closed it as a duplicate', () => {
    expect(notificationText.requestEnded({ title: 'محفظة', how: 'duplicate' })('ar').body).toContain('مكرر');
    expect(notificationText.requestEnded({ title: 'محفظة', how: 'closed' })('ar').body).toContain('صاحب');
    expect(notificationText.requestEnded({ title: 'محفظة', how: 'removed' })('ar').body).toContain('الإدارة');
  });
});
