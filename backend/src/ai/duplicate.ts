import { z } from 'zod';
import { structuredCall } from './claude.js';
import type { MatchableReport } from '../matching/types.js';

/**
 * Duplicate confirmation (proposal, section 8.2): two reports of the SAME type whose
 * computed score is very high. Claude Haiku reads both and says whether they describe
 * the same physical item. Only public attributes are sent: the confidential
 * verification details are never part of a MatchableReport.
 */
export const DuplicateSchema = z.object({
  is_duplicate: z.boolean().describe('True only if both reports describe the same physical item'),
  confidence: z.number().describe('0 to 1'),
  reason: z.string().describe('One short sentence in English for the administrator'),
  reason_ar: z.string().describe('The same sentence in Arabic (Modern Standard Arabic), for the administrator'),
});
export type DuplicateVerdict = z.infer<typeof DuplicateSchema>;

const SYSTEM = `You check a lost & found platform for duplicate reports.
You receive two reports of the SAME type (both "lost" or both "found") written by two different people,
which already score very high on category, colour, brand, place and date.
Decide whether they describe the SAME physical item (for example two people who found the same wallet,
or two family members who reported the same lost phone), or two different items that only look alike.
Treat a single clear conflict (a different colour, brand, model, size, contents or distinguishing mark) as
"not a duplicate". Descriptions may be in English or Arabic (including Libyan dialect): compare meaning, not wording.
You only advise: an administrator makes the decision, so be calibrated rather than generous.`;

function describe(r: MatchableReport) {
  const a = r.ai_attributes;
  return {
    title: r.title,
    description: r.description,
    category: r.category,
    color: r.color ?? undefined,
    brand: r.brand ?? undefined,
    date: r.event_date,
    place: [r.address_text, r.city].filter(Boolean).join(', ') || undefined,
    attributes: a
      ? { item_type: a.item_type, colors: a.colors, brand: a.brand, model: a.model, material: a.material, size: a.size, distinguishing_marks: a.distinguishing_marks }
      : undefined,
  };
}

export async function confirmDuplicate(a: MatchableReport, b: MatchableReport): Promise<DuplicateVerdict> {
  const out = await structuredCall({
    system: SYSTEM,
    schema: DuplicateSchema,
    maxTokens: 600,
    content: [{ type: 'text', text: JSON.stringify({ type: a.type, report_A: describe(a), report_B: describe(b) }) }],
  });
  return { ...out, confidence: Math.min(1, Math.max(0, out.confidence)) };
}
