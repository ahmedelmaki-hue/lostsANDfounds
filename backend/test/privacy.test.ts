import { describe, expect, it } from 'vitest';
import { isNoPhotoCategory, maskChatNumbers, maskLongNumbers, NUMBER_HIDDEN } from '../src/lib/privacy.js';

describe('maskLongNumbers', () => {
  it('hides Latin phone and ID numbers, with or without separators', () => {
    expect(maskLongNumbers('رقمي 0912345678')).toBe(`رقمي ${NUMBER_HIDDEN}`);
    expect(maskLongNumbers('call +218 91 234 5678')).toBe(`call ${NUMBER_HIDDEN}`);
    expect(maskLongNumbers('ID 119-850-123-456')).toBe(`ID ${NUMBER_HIDDEN}`);
  });

  it('hides Arabic-Indic and Persian digits', () => {
    expect(maskLongNumbers('رقمي ٠٩١٢٣٤٥٦٧٨')).toBe(`رقمي ${NUMBER_HIDDEN}`);
    expect(maskLongNumbers('جواز ۱۲۳۴۵۶۷۸')).toBe(`جواز ${NUMBER_HIDDEN}`);
  });

  it('hides the digits of a passport number that starts with letters', () => {
    expect(maskLongNumbers('passport LY1234567')).toBe(`passport LY${NUMBER_HIDDEN}`);
  });

  it('keeps short numbers: the last 3 digits, years, dates and prices', () => {
    const ok = 'اسمي أحمد وآخر 3 أرقام 567، ضاع يوم 10/11/2026 وفيه 150 دينار';
    expect(maskLongNumbers(ok)).toBe(ok);
    expect(maskLongNumbers('٥٦٧')).toBe('٥٦٧');
  });
});

describe('maskChatNumbers', () => {
  const kept = (text: string) => expect(maskChatNumbers(text)).toBe(text);

  it('keeps a Libyan mobile number, however it is written', () => {
    for (const n of ['0912345678', '091 234 5678', '092-1234567', '+218 91 234 5678', '218945678901', '00218925678901', '٠٩١٢٣٤٥٦٧٨', '۰۹۳ ۱۲۳ ۴۵۶۷']) kept(`رقمي ${n} كلمني`);
    kept('0912345678 0923456789');
    kept('نتلاقو الساعة 5 0912345678');
    kept('العمارة 120\n0912345678 الدور 3');
  });

  it('hides national ID, passport, card and other numbers', () => {
    for (const n of ['119850123456', '219901234567', '1 1985 0123 4567', '4321 0912 3456 7890', '4321 2189 1234 5678', '356938035643809', '1234567', '0961234567', '09123456789', '091234567', '+20 100 123 4567'])
      expect(maskChatNumbers(`رقم ${n}`)).toBe(`رقم ${NUMBER_HIDDEN}`);
    expect(maskChatNumbers('passport LY1234567')).toBe(`passport LY${NUMBER_HIDDEN}`);
  });

  it('hides an ID number written next to a phone number', () => {
    expect(maskChatNumbers('0912345678 119850123456')).toBe(`0912345678 ${NUMBER_HIDDEN}`);
    expect(maskChatNumbers('119850123456 و 0912345678')).toBe(`${NUMBER_HIDDEN} و 0912345678`);
  });
});

describe('isNoPhotoCategory', () => {
  it('forbids photos for documents and cash only', () => {
    expect(isNoPhotoCategory('documents')).toBe(true);
    expect(isNoPhotoCategory('cash')).toBe(true);
    expect(isNoPhotoCategory('wallet')).toBe(false);
    expect(isNoPhotoCategory(null)).toBe(false);
  });
});
