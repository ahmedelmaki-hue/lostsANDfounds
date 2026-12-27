import { z } from 'zod';

/** Attributes Claude Haiku extracts from a report's photos and description.
 *  Numeric bounds are enforced in code after parsing (see clamp helpers),
 *  which keeps the schema compatible with structured outputs. */
export const ItemAttributesSchema = z.object({
  item_type: z.string().describe('Short generic name of the item in English, e.g. "wallet", "iPhone", "car keys". Use "watch" for every kind of watch that is worn; one that hangs or stands is a "clock"'),
  category: z
    .enum(['wallet', 'phone', 'electronics', 'keys', 'bag', 'documents', 'cash', 'jewelry', 'clothing', 'glasses', 'pet', 'other'])
    .describe('Best-fitting category. Every watch, smartwatches included, is "jewelry"'),
  item_type_ar: z.string().describe('item_type in Modern Standard Arabic, for display only (e.g. "محفظة", "مودم 4G", "مفاتيح سيارة")'),
  colors: z.array(z.string()).describe('Main colours in lowercase English, most dominant first'),
  brand: z
    .string()
    .nullable()
    .describe('Brand of the item itself, in Latin letters ("Hyundai" for هيونداي), if visible or written anywhere: the brand field, the title or the description. Not the brand of something inside it. Otherwise null'),
  model: z.string().nullable().describe('Model if visible or stated, otherwise null'),
  material: z.string().nullable(),
  size: z.string().nullable().describe('small / medium / large or a stated size'),
  distinguishing_marks: z
    .array(z.string())
    .describe('In English, translated when the report is in Arabic. Visible or described stickers, scratches, engravings, cases, keychains, etc. (public, non-confidential)'),
  distinguishing_marks_ar: z.array(z.string()).describe('distinguishing_marks in Modern Standard Arabic, same items in the same order, for display only'),
  keywords_en: z.array(z.string()).describe('5-12 lowercase English search keywords'),
  keywords_ar: z.array(z.string()).describe('5-12 Arabic search keywords (Modern Standard Arabic and common Libyan wording)'),
  summary_en: z.string().describe('One-sentence neutral description in English'),
  summary_ar: z.string().describe('One-sentence neutral description in Arabic'),
  contains_sensitive_document: z
    .boolean()
    .describe('True if the photo shows an ID card, passport, bank card number or similar sensitive document'),
  photo_matches_report: z
    .boolean()
    .nullable()
    .describe(
      'null when no photo is attached. true if the photos show the item the text describes. false if they show something unrelated (a person, a landscape, a screenshot, a meme, a different kind of object) or inappropriate content',
    ),
  photo_issue: z.string().nullable().describe('When photo_matches_report is false: one short sentence for the moderator saying what the photo shows instead. Otherwise null'),
  photo_issue_ar: z.string().nullable().describe('photo_issue in Modern Standard Arabic, or null when photo_issue is null'),
  confidence: z.number().describe('0-1 confidence in the extraction'),
});
export type ItemAttributes = z.infer<typeof ItemAttributesSchema>;

export const CandidateScoresSchema = z.object({
  scores: z.array(
    z.object({
      candidate: z.string().describe('The candidate label, e.g. "C3"'),
      score: z.number().describe('0-100 likelihood that this is the same physical item'),
      reason: z.string().describe('One short sentence citing the matching or conflicting attributes'),
    }),
  ),
});
export type CandidateScores = z.infer<typeof CandidateScoresSchema>;

export const SmartSearchSchema = z.object({
  photo_relevant: z
    .boolean()
    .nullable()
    .describe(
      'null when the user attached no photo. true if the photo shows an item consistent with what they are looking for. false if it shows something unrelated (a person, a landscape, a screenshot, an object of a different kind)',
    ),
  // The AI reads what the person is looking for; the backend scores the candidates
  // with the weighted formula (matching/weightedScore.ts).
  query: z
    .object({
      item_type: z.string().nullable().describe('Short generic English name of the lost item, e.g. "laptop", "wallet", "4G modem"'),
      category: z
        .enum(['wallet', 'phone', 'electronics', 'keys', 'bag', 'documents', 'cash', 'jewelry', 'clothing', 'glasses', 'pet', 'other'])
        .nullable(),
      keywords_en: z
        .array(z.string())
        .describe('4-8 other English names and the wider sort of the same item, singular, e.g. for "guitar": "acoustic guitar", "string instrument", "musical instrument". Never colours, places or things that come with it'),
      colors: z.array(z.string()).describe('Colours the person gave or the photo shows, lowercase English'),
      brand: z.string().nullable(),
    })
    .describe('What the person is looking for, from their description, answers and photo only'),
});
export type SmartSearchOutput = z.infer<typeof SmartSearchSchema>;

export const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isFinite(n) ? n : lo));
