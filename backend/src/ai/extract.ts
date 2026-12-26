import type Anthropic from '@anthropic-ai/sdk';
import { clamp, ItemAttributesSchema, type ItemAttributes } from './schemas.js';
import { imageBlock, structuredCall, type ImageInput } from './claude.js';

const SYSTEM = `You analyse reports in a lost & found app used in Libya.
Given the photos and the text a user wrote about a lost or found item, extract the item's attributes as JSON.

Rules:
- Users write in English, Modern Standard Arabic, or Libyan Arabic dialect, sometimes mixed. Understand all of them.
- Describe only what is visible in the photos or stated in the text. Use null or an empty list rather than guessing.
- If the text and the photo disagree, prefer the photo for colour and appearance, and the text for brand and contents.
- Never transcribe personal data (names, ID numbers, card numbers, phone numbers) into any field, even if visible.
- summary_en / summary_ar are shown publicly: describe the item only, never where it was lost or found, and never
  state an amount of money (it is the owner's proof of ownership).
- Check the photos against the report: set photo_matches_report to false if they do not show the reported item
  (unrelated picture, a person, a screenshot, inappropriate content) and say why in photo_issue. In that case
  describe the item from the text only.
- brand: the brand of the item itself, written in Latin letters, from the photo, the brand field, the title or the
  description, in any language or spelling ("مفاتيح هيونداي" → "Hyundai", "جوال سامسونج" → "Samsung", "ابل" → "Apple").
  Not the brand of something inside it ("a bag with a Dell laptop in it" has no brand). Never guess one.
- item_type is as specific as the report allows, and no more: "car keys" only when a car, a car brand or a
  car remote is named or visible, "house keys" when the person says so ("مفاتيح بيت", "مفتاح الحوش"), else "keys".
- Libyan words to read correctly (they are common in reports): دزدان / دازدان / بزطام / بورتفوي = wallet; شكارة = bag or sack;
  نقال / تلفون / موبايل = phone; سويتش = car key; مفاتيح الحوش = house keys; سبيدرو / سبيدروات / سبادري = sneakers (not sandals);
  شبشب = slippers; كاسكيطة / كاسكيت = cap; جاكيتة = jacket; نضارة = glasses; كارطة / كارت = card; باسبور = passport;
  رخصة سواقة = driving licence; قطوس / بسة = cat; فلاشة = USB flash drive; حلق / خراص = earrings; دبلة / محبس = ring;
  سلسال = necklace; سبحة = prayer beads; دهب = gold; فضة = silver; قهوي = brown; رصاصي = grey; كحلي / كحلة = navy;
  بمبي = pink; سماوي = light blue; عنابي = maroon; زيتي = olive green; short feminine colours (سودا، بيضا، حمرا،
  صفرا، خضرا، زرقا) are the colours themselves; سامسونق = Samsung; مشعور / مشعورة = cracked; متاع = belonging to;
  شحن / شاحن / شاحنة / وصلة / سلك / كيبل before a device = its charger or charging cable, not the device ("شحن هاتف ايفون" →
  "iPhone charger"), and كفر / جراب / غطاء = its case; but "ايفون ما يشحنش" (does not charge) is a phone, "شاحن متنقل" a power bank.
- Internet devices of Libyan providers: LTT, Libyana (ليبيانا) and Almadar (المدار) are internet companies, not brands.
  "LTT 4G", "راوتر ليبيانا", "مودم المدار", "واي فاي متنقل" or "4G" alone (also misspelt, like "4h") describe a 4G modem or
  router: item_type "4G modem". Its brand is the maker (Huawei, ZTE, TP-Link…) and only when one is given; the
  company goes into the keywords.
- keywords_en / keywords_ar should help someone searching in either language find this item.`;

export async function extractAttributes(
  report: { type: string; title: string; description: string; category: string; color?: string | null; brand?: string | null },
  images: ImageInput[],
): Promise<ItemAttributes> {
  const content: Anthropic.ContentBlockParam[] = [
    ...images.slice(0, 3).map(imageBlock),
    {
      type: 'text',
      text: [
        `Report type: ${report.type}`,
        `User-selected category: ${report.category}`,
        `Title: ${report.title}`,
        `Description: ${report.description || '(none)'}`,
        `Colour (user): ${report.color || '(not given)'}`,
        `Brand (user): ${report.brand || '(not given)'}`,
        images.length ? `${images.length} photo(s) attached above.` : 'No photo attached.',
      ].join('\n'),
    },
  ];

  const out = await structuredCall({ system: SYSTEM, content, schema: ItemAttributesSchema });
  return {
    ...out,
    colors: out.colors.map((c) => c.toLowerCase()).slice(0, 4),
    keywords_en: out.keywords_en.slice(0, 15),
    keywords_ar: out.keywords_ar.slice(0, 15),
    distinguishing_marks: out.distinguishing_marks.slice(0, 8),
    // Without photos there is nothing to check, whatever the model says.
    photo_matches_report: images.length ? out.photo_matches_report : null,
    photo_issue: images.length && out.photo_matches_report === false ? (out.photo_issue ?? '').slice(0, 200) || null : null,
    confidence: clamp(out.confidence, 0, 1),
  };
}
