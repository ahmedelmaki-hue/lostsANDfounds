import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getMessaging, type Messaging } from 'firebase-admin/messaging';
import { db } from '../lib/supabase.js';

let messaging: Messaging | null | undefined;

function fcm(): Messaging | null {
  if (messaging !== undefined) return messaging;
  const b64 = process.env.FIREBASE_SERVICE_ACCOUNT_B64;
  if (!b64) {
    console.warn('[notify] FIREBASE_SERVICE_ACCOUNT_B64 not set — push notifications disabled (in-app inbox still works)');
    messaging = null;
    return null;
  }
  try {
    const credentials = JSON.parse(Buffer.from(b64, 'base64').toString('utf8'));
    const app = getApps()[0] ?? initializeApp({ credential: cert(credentials) });
    messaging = getMessaging(app);
  } catch (e) {
    console.error('[notify] Firebase init failed:', e);
    messaging = null;
  }
  return messaging;
}

/** "enabled" when Firebase credentials are configured and valid (shown on /health). */
export function pushStatus(): 'enabled' | 'disabled' {
  return fcm() ? 'enabled' : 'disabled';
}

export type NotificationType =
  | 'match'
  | 'report_approved'
  | 'report_rejected'
  | 'claim_new'
  | 'claim_decision'
  | 'message'
  | 'status';

/** Stores an in-app notification and sends a push to the user's device if registered. */
export async function notify(
  userId: string,
  n: { type: NotificationType; title: string; body: string; data?: Record<string, string> },
): Promise<void> {
  const data = n.data ?? {};
  const { error } = await db().from('notifications').insert({ user_id: userId, type: n.type, title: n.title, body: n.body, data });
  if (error) console.error('[notify] insert failed:', error.message);

  const m = fcm();
  if (!m) return;
  const { data: profile } = await db().from('profiles').select('fcm_token').eq('id', userId).maybeSingle();
  const token = profile?.fcm_token;
  if (!token) return;
  try {
    await m.send({
      token,
      notification: { title: n.title, body: n.body },
      data: { type: n.type, ...data },
      android: { priority: 'high', notification: { channelId: 'lost_found_default' } },
    });
  } catch (e: unknown) {
    const code = (e as { code?: string }).code;
    // Remove tokens that FCM reports as permanently invalid.
    if (code === 'messaging/registration-token-not-registered' || code === 'messaging/invalid-registration-token') {
      await db().from('profiles').update({ fcm_token: null }).eq('id', userId);
    } else {
      console.error('[notify] push failed:', e);
    }
  }
}
