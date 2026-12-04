import 'dotenv/config';
import { z } from 'zod';

const bool = z
  .string()
  .optional()
  .transform((v) => v === 'true' || v === '1');

const EnvSchema = z.object({
  PORT: z.coerce.number().default(4000),
  CORS_ORIGINS: z.string().default('http://localhost:5173'),

  SUPABASE_URL: z.string().url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(10),

  ANTHROPIC_API_KEY: z.string().optional(),
  AI_MODEL: z.string().default('claude-haiku-5-5'),

  MATCH_MAX_KM: z.coerce.number().default(25),
  MATCH_DAYS_BEFORE: z.coerce.number().int().default(3),
  MATCH_DAYS_AFTER: z.coerce.number().int().default(45),
  MATCH_MAX_CANDIDATES: z.coerce.number().int().default(15),
  // The match score's weights and thresholds (50 shown / 80 notified) are fixed by the
  // proposal: see matching/weightedScore.ts. MATCH_THRESHOLD / MATCH_WEIGHT_AI are no
  // longer used and are ignored if still set.
  AUTO_APPROVE_REPORTS: bool,

  FIREBASE_SERVICE_ACCOUNT_B64: z.string().optional(),

  SMS_HOOK_SECRET: z.string().optional(),
  SMS_GATEWAY_URL: z.string().optional(),
  SMS_GATEWAY_TOKEN: z.string().optional(),
  SMS_SENDER_ID: z.string().default('LostFound'),
});

export type Env = z.infer<typeof EnvSchema>;

/** Validated configuration. Parsed lazily so that the evaluation script and
 *  unit tests can import pure modules without a full .env. */
let cached: Env | null = null;
export function env(): Env {
  if (!cached) {
    const parsed = EnvSchema.safeParse(process.env);
    if (!parsed.success) {
      console.error('Invalid environment configuration:');
      for (const issue of parsed.error.issues) console.error(`  ${issue.path.join('.')}: ${issue.message}`);
      process.exit(1);
    }
    cached = parsed.data;
  }
  return cached;
}
