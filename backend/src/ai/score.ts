import { clamp, CandidateScoresSchema } from './schemas.js';
import { structuredCall } from './claude.js';
import type { CandidateContext, MatchableReport } from '../matching/types.js';

const SYSTEM = `You are the matching analyst of a lost & found platform.
You receive one SOURCE report and a list of CANDIDATE reports of the opposite type (lost vs found)
that already passed category, distance and date filters. For every candidate, estimate the probability (0-100)
that it describes the SAME physical item as the source.

Scoring guidance:
- 85-100: specific attributes agree (brand/model, colours, distinguishing marks) and nothing conflicts.
- 60-84: generally consistent, no conflicts, but few specific details.
- 30-59: same kind of item but key details are missing or vague.
- 0-29: a clear conflict (different colour, brand, model, size or contents) or a different kind of item.
A single hard conflict (e.g. black vs red, Samsung vs iPhone) should keep the score below 30.
Descriptions may be in English or Arabic (including Libyan dialect) — compare meaning, not wording.
You only advise: humans make the final decision, so be calibrated rather than generous.
The reason is shown to BOTH users, so it may cite ONLY public attributes: category, colour, brand and dates.
Never mention addresses, place names, landmarks or distances (locations are private), and never mention the
contents, amounts of money, model, distinguishing marks or any detail taken from a FOUND report's description or photos: those
are hidden from the public so that a claimant must describe the item from their own knowledge.
Return one entry per candidate, using the candidate labels exactly as given.`;

function describe(r: MatchableReport): Record<string, unknown> {
  const a = r.ai_attributes;
  return {
    type: r.type,
    title: r.title,
    description: r.description,
    category: r.category,
    color: r.color ?? undefined,
    brand: r.brand ?? undefined,
    date: r.event_date,
    place: [r.address_text, r.city].filter(Boolean).join(', ') || undefined,
    ai_attributes: a
      ? {
          item_type: a.item_type,
          colors: a.colors,
          brand: a.brand,
          model: a.model,
          material: a.material,
          size: a.size,
          distinguishing_marks: a.distinguishing_marks,
          summary: a.summary_en,
        }
      : undefined,
  };
}

export async function aiScoreCandidates(
  source: MatchableReport,
  candidates: CandidateContext[],
): Promise<Map<string, { score: number; reason: string }>> {
  const result = new Map<string, { score: number; reason: string }>();
  if (!candidates.length) return result;

  // Short labels instead of UUIDs: easier for the model, and unknown labels are simply ignored.
  const labelled = candidates.map((c, i) => ({ label: `C${i + 1}`, c }));
  const payload = {
    source: describe(source),
    candidates: labelled.map(({ label, c }) => ({
      label,
      distance_km: c.distanceKm == null ? 'unknown' : Math.round(c.distanceKm * 10) / 10,
      days_between_lost_and_found: c.dayGap,
      ...describe(c.report),
    })),
  };

  const out = await structuredCall({
    system: SYSTEM,
    content: [{ type: 'text', text: JSON.stringify(payload, null, 1) }],
    schema: CandidateScoresSchema,
    maxTokens: 6000,
  });

  const byLabel = new Map(labelled.map(({ label, c }) => [label, c.report.id]));
  for (const s of out.scores) {
    const id = byLabel.get(s.candidate.trim());
    if (id) result.set(id, { score: clamp(s.score, 0, 100), reason: s.reason.slice(0, 300) });
  }
  return result;
}
