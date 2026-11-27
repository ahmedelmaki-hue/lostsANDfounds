import express, { Router } from 'express';
import { Webhook } from 'standardwebhooks';

/**
 * Supabase Auth "Send SMS" hook.
 * Supabase generates the OTP and calls this endpoint; we deliver it through
 * a configurable SMS gateway (e.g. a Libyan SMS provider). The request is
 * signed with Standard Webhooks; unsigned or forged calls are rejected.
 *
 * Configure in Supabase Dashboard → Authentication → Hooks → Send SMS hook
 *   URL:    https://<your-api>/hooks/send-sms
 *   Secret: copy into SMS_HOOK_SECRET
 */
export const hooksRouter = Router();

hooksRouter.post('/hooks/send-sms', express.text({ type: '*/*', limit: '64kb' }), async (req, res) => {
  const secret = process.env.SMS_HOOK_SECRET;
  if (!secret) {
    res.status(500).json({ error: { http_code: 500, message: 'SMS hook not configured' } });
    return;
  }

  let payload: { user: { phone: string }; sms: { otp: string } };
  try {
    const wh = new Webhook(secret.replace(/^v1,whsec_/, ''));
    const headers = Object.fromEntries(Object.entries(req.headers).map(([k, v]) => [k, String(v)]));
    payload = wh.verify(req.body as string, headers) as typeof payload;
  } catch {
    res.status(401).json({ error: { http_code: 401, message: 'Invalid signature' } });
    return;
  }

  const phone = payload.user.phone.startsWith('+') ? payload.user.phone : `+${payload.user.phone}`;
  const text = `Lost & Found verification code: ${payload.sms.otp}. Do not share it with anyone.`;

  const gateway = process.env.SMS_GATEWAY_URL;
  if (!gateway) {
    // Development mode: print the code instead of sending it.
    console.log(`[sms-hook] DEV MODE — OTP for ${phone}: ${payload.sms.otp}`);
    res.json({});
    return;
  }

  try {
    // Generic JSON gateway contract; adapt field names to the chosen provider.
    const r = await fetch(gateway, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(process.env.SMS_GATEWAY_TOKEN ? { Authorization: `Bearer ${process.env.SMS_GATEWAY_TOKEN}` } : {}),
      },
      body: JSON.stringify({ to: phone, from: process.env.SMS_SENDER_ID ?? 'LostFound', message: text }),
    });
    if (!r.ok) throw new Error(`gateway responded ${r.status}`);
    res.json({});
  } catch (e) {
    console.error('[sms-hook] delivery failed:', e);
    res.status(502).json({ error: { http_code: 502, message: 'Could not send the SMS. Please try again.' } });
  }
});
