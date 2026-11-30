import type Anthropic from '@anthropic-ai/sdk';
import { clamp, SmartSearchSchema } from './schemas.js';
import { imageBlock, structuredCall, type ImageInput } from './claude.js';
import type { MatchableReport } from '../matching/types.js';

const SYSTEM = `You help a person in Libya find an item they lost, among FOUND-item reports published by other users.
You get the user's description (and maybe a photo), their answers to earlier clarifying questions, and a list
of candidate found reports with ONLY their public attributes.

1. Rank the candidates by how likely each one is the user's item (score 0-100). Include only candidates scoring 20 or more.
2. If several candidates remain plausible, ask at most 2 short clarifying questions that would best tell them apart.

Strict rules for questions:
- Ask only about general, publicly visible characteristics: colour, brand, size, material, case/cover, stickers, where/when it was lost.
- Never reveal, hint at, or ask the user to confirm specific hidden details of a candidate (contents, serial numbers,
  engraved names, what is inside a wallet, lock-screen pictures, etc.). Those are reserved for ownership verification.
- Never ask something the user already answered.
- If a photo is attached, first decide photo_relevant. If it is false (the photo does not show an item like the one
  being searched for), ignore the photo completely and rank on the text and answers only.
- Exact locations of found items are private: never mention a candidate's place in "why", and never offer
  candidate places as answer options. You may ask the user where they lost the item, with neutral options.
- The description, model, contents, amounts of money and marks of found items are hidden from the user (only category, colour,
  brand, city and date are public). "why" may cite only those public attributes. Answer options must be
  generic choices (e.g. "black / brown / other"), never a detail copied from a candidate.
- Write questions and "why" texts in the same language the user used (Arabic or English).
The user decides by themselves whether to contact a finder; do not tell them an item is definitely theirs.`;

export async function smartSearchRank(input: {
  text: string;
  image?: ImageInput | null;
  answers: { question: string; answer: string }[];
  candidates: MatchableReport[];
}) {
  const labelled = input.candidates.map((r, i) => ({ label: `F${i + 1}`, r }));
  const content: Anthropic.ContentBlockParam[] = [];
  if (input.image) content.push(imageBlock(input.image));
  content.push({
    type: 'text',
    text: JSON.stringify(
      {
        user_description: input.text || '(see photo)',
        user_photo_attached: Boolean(input.image),
        previous_answers: input.answers,
        candidates: labelled.map(({ label, r }) => ({
          label,
          title: r.title,
          description: r.description,
          category: r.category,
          color: r.color,
          brand: r.brand,
          found_on: r.event_date,
          // City only: the street address is private and the user sees the "why" text.
          city: r.city,
          attributes: r.ai_attributes
            ? {
                item_type: r.ai_attributes.item_type,
                colors: r.ai_attributes.colors,
                brand: r.ai_attributes.brand,
                model: r.ai_attributes.model,
                distinguishing_marks: r.ai_attributes.distinguishing_marks,
              }
            : undefined,
        })),
      },
      null,
      1,
    ),
  });

  const out = await structuredCall({ system: SYSTEM, content, schema: SmartSearchSchema, maxTokens: 6000 });
  const byLabel = new Map(labelled.map(({ label, r }) => [label, r.id]));
  return {
    photoRelevant: input.image ? out.photo_relevant : null,
    results: out.results
      .map((x) => ({ id: byLabel.get(x.candidate.trim()), score: clamp(x.score, 0, 100), why: x.why }))
      .filter((x): x is { id: string; score: number; why: string } => Boolean(x.id))
      .sort((a, b) => b.score - a.score),
    questions: out.questions.slice(0, 2).map((q) => ({ question: q.question, options: q.options.slice(0, 5) })),
  };
}
