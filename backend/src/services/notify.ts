import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getMessaging, type Messaging } from 'firebase-admin/messaging';
import { db } from '../lib/supabase.js';
import { DEFAULT_LANG, parseLang, type Lang, type NotificationText } from './notificationText.js';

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

/** The recipient's device token and app language. Before migration 0007 there is
 *  no language column, so it falls back to the default language. */
async function recipient(userId: string): Promise<{ token: string | null; lang: Lang }> {
  const withLang = await db().from('profiles').select('fcm_token, language').eq('id', userId).maybeSingle();
  if (!withLang.error) {
    return { token: withLang.data?.fcm_token ?? null, lang: parseLang(withLang.data?.language) ?? DEFAULT_LANG };
  }
  const { data } = await db().from('profiles').select('fcm_token').eq('id', userId).maybeSingle();
  return { token: data?.fcm_token ?? null, lang: DEFAULT_LANG };
}

/** Stores an in-app notification and sends a push to the user's device if registered.
 *  The text is written in the language the recipient uses in the app. */
export async function notify(
  userId: string,
  n: { type: NotificationType; text: NotificationText; data?: Record<string, string> },
): Promise<void> {
  const data = n.data ?? {};
  const { token, lang } = await recipient(userId);
  const { title, body } = n.text(lang);
  const { error } = await db().from('notifications').insert({ user_id: userId, type: n.type, title, body, data });
  if (error) console.error('[notify] insert failed:', error.message);

  const m = fcm();
  if (!m || !token) return;
  // The push goes out in the background: the request that caused it (a contact request, a
  // message…) answers as soon as the inbox copy is saved, instead of waiting for Firebase,
  // whose first call after the server wakes up can take seconds.
  void sendPush(m, userId, token, n.type, title, body, data);
}

async function sendPush(m: Messaging, userId: string, token: string, type: NotificationType, title: string, body: string, data: Record<string, string>) {
  try {
    await m.send({
      token,
      notification: { title, body },
      data: { type, ...data },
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
