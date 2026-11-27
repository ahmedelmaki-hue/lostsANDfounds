import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import type { z } from 'zod';

/**
 * Thin wrapper around the Anthropic SDK used by every AI feature.
 * - Structured outputs + Zod: the model's JSON is validated before use.
 * - Low effort: extraction and ranking are simple tasks; this keeps
 *   latency and cost down (Claude Haiku 5.5 defaults to "medium").
 */

let client: Anthropic | null = null;

export function aiEnabled(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
}

export function aiModel(): string {
  return process.env.AI_MODEL || 'claude-haiku-5-5';
}

function anthropic(): Anthropic {
  if (!client) client = new Anthropic({ maxRetries: 3, timeout: 60_000 });
  return client;
}

export class AiRefusalError extends Error {}

export async function structuredCall<S extends z.ZodType>(opts: {
  system: string;
  content: Anthropic.ContentBlockParam[];
  schema: S;
  maxTokens?: number;
  effort?: 'low' | 'medium' | 'high';
}): Promise<z.infer<S>> {
  const response = await anthropic().messages.parse({
    model: aiModel(),
    max_tokens: opts.maxTokens ?? 4000,
    system: [{ type: 'text', text: opts.system, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: opts.content }],
    output_config: { effort: opts.effort ?? 'low', format: zodOutputFormat(opts.schema) },
  });

  if (response.stop_reason === 'refusal') {
    throw new AiRefusalError(`Model declined the request (${response.stop_details?.category ?? 'unknown'})`);
  }
  if (response.stop_reason === 'max_tokens') {
    throw new Error('AI output was truncated (max_tokens reached)');
  }
  if (response.parsed_output == null) {
    throw new Error('AI output did not match the expected JSON schema');
  }
  return response.parsed_output as z.infer<S>;
}

export type ImageInput = { data: string; mediaType: 'image/jpeg' | 'image/png' | 'image/webp' };

export function imageBlock(img: ImageInput): Anthropic.ImageBlockParam {
  return { type: 'image', source: { type: 'base64', media_type: img.mediaType, data: img.data } };
}
