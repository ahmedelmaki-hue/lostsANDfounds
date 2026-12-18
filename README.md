# AI-Powered Lost & Found Management System (Libya)

A mobile app (Android, Flutter) for citizens and a web dashboard (React) for administrators. Lost and found items are reported in one place; a hybrid matching engine (location, time and category filters plus **Claude Haiku 5.5**) proposes matches, and the people involved decide.

```
project/
├── supabase/      PostgreSQL + PostGIS schema, Row Level Security, storage bucket, SQL functions
├── backend/       Node.js + Express + TypeScript REST API, AI pipeline, evaluation
├── dashboard/     React + Vite + Tailwind + Recharts + Leaflet admin dashboard
└── mobile/        Flutter Android app (Riverpod, Dio, supabase_flutter, flutter_map, FCM)
```

## How it works

```
 Mobile app ──(Supabase Auth: phone OTP)──► Supabase Auth ──(Send-SMS hook)──► backend /hooks/send-sms ──► SMS gateway
     │ photos (compressed JPEG) ─────────► Supabase Storage (private bucket, per-user folders)
     │ REST + JWT
     ▼
 Node.js API ──► PostgreSQL/PostGIS (service role, RLS for direct access)
     │
     ├─ 1. Extraction   Claude Haiku reads photos + text (Arabic / English / Libyan dialect)
     │                  → validated JSON (Zod structured output): type, colours, brand, marks, keywords AR/EN
     ├─ 2. Filtering    SQL match_candidates(): opposite type, ≤ 25 km (PostGIS), date window; same category first
     │                  + deterministic filter score (distance, time, colour, brand, shared words)
     ├─ 3. AI scoring   Claude Haiku scores the shortlist 0–100 with a one-line reason
     └─ 4. Final score  0.65 × AI + 0.35 × filters ≥ 60 → match stored → push (FCM) + in-app notification
```

**The AI proposes and people decide.** The AI never sees private details and never approves a handover.

**Every private chat starts with a contact request that the report owner accepts:**

- On a **found** report, the owner of the lost item sends *"This is mine"* with a private detail as proof (contents, marks, lock-screen picture…). The finder holds the item, compares, and accepts or rejects.
- On a **lost** report, a finder sends *"I found it"* with a description of the item. The owner checks it and accepts or rejects.
- Accepting opens the chat. Either side then marks the item as returned.

The request's message and the finder's verification detail are shown **only to the two people involved** — not to administrators (they see the status only and cannot decide requests) and not to the AI. Phone numbers stay hidden throughout; chat messages go through the API only, so numbers are masked and blocks are enforced.

### Features by module (MoSCoW)

| Module | Status |
|---|---|
| Accounts: phone-number OTP (SMS hook), profile | Must ✅ |
| Reports: photos (compressed), category, colour, brand, date, GPS/map location, city | Must ✅ |
| Search & filters (type, category, city, keywords, dates) | Must ✅ |
| AI matching: extraction → filters → AI score → hybrid score | Must ✅ |
| Notifications: FCM push + in-app inbox (match, approval/rejection, claims, messages, status) | Must ✅ |
| Admin: report review, user block/role, flagged content, stats by city/item, map | Must ✅ |
| AI-assisted smart search with clarifying questions (never reveals hidden details) | Could ✅ |
| In-app messaging (phone numbers masked) | Could ✅ |
| Full recovery workflow: contact request (with proof) → owner accepts → chat → returned | Could ✅ |
| Evaluation: Precision / Recall / F1 / response time, filters vs Haiku vs hybrid | ✅ |

Safety measures: exact report locations are private (see below), private photo bucket with signed URLs, photos in the `documents` category are not sent to the AI, AI output is validated against a schema, daily rate limits on reports, contact requests and smart search, report flagging, and a blocked user's posts are hidden.

### Location privacy (design decision)

The app has **no public map**. Showing every report's exact position to all users would reveal where people live or work, and would help a fraudster claim a found item ("I lost it right there, on Sunday"). The exact location is therefore used in two places only:

- **Input:** the user picks the location on a map (or GPS) when creating a report.
- **Matching:** PostGIS computes distances inside the database (`match_candidates`), so matching accuracy is unchanged.

Only the report's owner and administrators see the exact coordinates and street address (the dashboard keeps its map). Everyone else sees the city.

**Found items are protected from false claims.** Lost reports are shown in full (their owners want them seen). For a **found** report, everyone except the finder and administrators sees only the category, colour, brand, city, date and title: the photos, description, model and AI summary are hidden by the server until a contact request between the two people is accepted. A claimant therefore has to describe the item from their own knowledge, not from what the app showed them. Keyword search does not match found-report descriptions, and the AI is told to cite only public attributes in texts shown to users.

**Official documents (ID cards, passports…) and anti-phishing.** A fake "found passport" post could be used to harvest people's full names and document numbers. So: photos are not allowed for the `documents` category (enforced in the app and the API, and never sent to the AI); a request about a document asks only for the first name and the last 3 digits (shown as a red warning); a chat about a document shows a fixed notice (*never pay to get it back; prefer a handover at a police station or a public place*); and long numbers — 6 or more digits, Latin or Arabic (٠-٩) — are masked automatically in report titles and descriptions, contact requests and chat messages.

**Cash.** Loose money has its own category (`cash`) and is treated like documents: no photos, and the amount is never published. The app asks people not to write amounts in titles or lost-report descriptions; the real owner proves ownership by stating the exact amount (and how it was: notes, envelope…) in the private request, which only the finder sees. The API withholds the coordinates, the distance between matched reports is rounded to whole kilometres, the AI is told never to mention places in texts shown to users, and migration `0003` stops end users from reading the report tables directly.

---

## 1. Supabase

1. Create a project at supabase.com.
2. **SQL editor** → on a new project, run [supabase/setup_all.sql](supabase/setup_all.sql) once (all migrations in one transaction). Or run the migrations in order: [0001_init.sql](supabase/migrations/0001_init.sql) (tables, PostGIS, RLS policies, the `report-photos` bucket, stats and matching functions), [0002_grants.sql](supabase/migrations/0002_grants.sql) (table privileges) [0003_location_privacy.sql](supabase/migrations/0003_location_privacy.sql) (end users can no longer read report tables directly) [0004_contact_requests.sql](supabase/migrations/0004_contact_requests.sql) (contact requests in both directions; chat messages only through the API) [0005_cash_category.sql](supabase/migrations/0005_cash_category.sql) (the cash category) and [0006_conversation_read_state.sql](supabase/migrations/0006_conversation_read_state.sql) (unread chats).
3. **Authentication → Providers → Phone**: enable phone sign-in.
4. **Authentication → Hooks → Send SMS hook**: type *HTTPS*, URL `https://<your-api-host>/hooks/send-sms`. Generate a secret and copy it into `SMS_HOOK_SECRET`. While developing locally, expose the backend with a tunnel (e.g. `cloudflared tunnel --url http://localhost:4000`). Without an SMS gateway configured, the OTP is printed in the backend console. Supabase *test phone numbers* (Auth → Providers → Phone) also work without any SMS.
5. **Dashboard manager**: run [0015_staff_accounts.sql](supabase/migrations/0015_staff_accounts.sql), then `cd backend && npm run manager` (asks for a username and a password; run it again to reset a forgotten one). The manager adds moderators in the dashboard.

## 2. Backend (Node.js)

```bash
cd backend
npm install
cp .env.example .env      # fill in SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, ANTHROPIC_API_KEY, ...
npm run dev               # http://localhost:4000/health
```

| Variable | Purpose |
|---|---|
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Database / storage access (keep the service key secret) |
| `ANTHROPIC_API_KEY`, `AI_MODEL` | Claude API key; model defaults to `claude-haiku-5-5`. Without a key, the system runs filters-only. |
| `MATCH_*` | Distance (km), date window, shortlist size, threshold, AI weight |
| `AUTO_APPROVE_REPORTS` | `true` skips admin review (useful for demos) |
| `FIREBASE_SERVICE_ACCOUNT_B64` | Base64 of the Firebase service-account JSON, for push notifications |
| `SMS_HOOK_SECRET`, `SMS_GATEWAY_URL`, `SMS_GATEWAY_TOKEN` | OTP delivery through your SMS provider |

Scripts: `npm run build`, `npm start`, `npm test` (unit tests), `npm run eval`.

### Main API endpoints

All endpoints except `/health`, `/categories` and the hook need `Authorization: Bearer <supabase access token>`.

| | |
|---|---|
| `GET /reports` `?type&category&city&q&from&to` | Published reports |
| `POST /reports` · `GET/PATCH/DELETE /reports/:id` · `GET /reports/mine` | Report CRUD |
| `GET /reports/:id/matches` · `POST /matches/:id/dismiss` | AI matches for my report; "not mine" hides one for me only |
| `POST /search/smart` | AI-assisted smart search (text/photo + answers) |
| `POST /reports/:id/flag` | Report suspicious content |
| `POST /reports/:id/claims` · `GET /claims/incoming\|mine` · `POST /claims/:id/decision\|returned\|cancel` | Contact requests (both directions), decided by the report owner only |
| `GET /conversations` · `GET/POST /conversations/:id/messages` | Private chat (opened only by an accepted request) |
| `GET/PATCH /me` · `POST /me/fcm-token` · `GET /notifications` | Profile & notifications |
| `GET /admin/stats\|reports\|users\|flags\|matches\|claims`, `POST /admin/reports/:id/review` … | Admin |

### Evaluating the matching engine

[backend/eval/dataset.ts](backend/eval/dataset.ts) contains 47 synthetic reports (Arabic, English, Libyan dialect) across Tripoli, Benghazi and Misrata. It has 18 known true pairs plus hard negatives: same place and day but a different colour, brand or model.

```bash
npm run eval                            # filters only — free, offline
npm run eval -- --mode all              # filters vs Claude Haiku only vs hybrid (uses the API)
npm run eval -- --mode all --extract    # also run attribute extraction first
```

Results are printed as a table (Precision, Recall, F1, TP/FP/FN, avg & p95 latency, AI calls) and saved to `eval/results-*.json`. Baseline measured here, filters only: **P 0.773 · R 0.944 · F1 0.850** (5 false positives, all hard negatives). The AI modes need an API key and were not run.

## 3. Admin dashboard

```bash
cd dashboard
npm install
cp .env.example .env      # VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, VITE_API_URL
npm run dev               # http://localhost:5173
```

Pages: overview statistics (reports over time, most lost items, by city), report review with AI analysis and moderation, map (with the review panel), AI matches, contact requests (status only, no content), flagged content, and users (block/unblock, admin role).

## 4. Mobile app (Flutter, Android)

```bash
cd mobile
flutter pub get
flutter run \
  --dart-define=SUPABASE_URL=https://YOUR-PROJECT.supabase.co \
  --dart-define=SUPABASE_ANON_KEY=your-anon-key \
  --dart-define=API_URL=http://10.0.2.2:4000      # emulator → host machine; use your LAN IP on a phone
```

Push notifications: create a Firebase project, add an Android app with package `ly.lostfound.lost_found`, and place `google-services.json` in `mobile/android/app/`. Then add the Google services Gradle plugin as described by `flutterfire configure`. Without it, the app works normally and notifications appear in the in-app inbox.

Screens: phone OTP sign-in, profile, browse/search with filters, report form (camera/gallery, compression, map picker, GPS, private verification detail), report detail (AI summary, matches, contact request, flag; the location map is shown to the owner only), smart search with clarifying questions (its own tab), messages/chat, contact requests (received / sent), notifications, profile.

## 5. Deploying on Render (auto-deploy from GitHub)

[render.yaml](render.yaml) is a Render Blueprint for the API (Node web service) and the admin dashboard (static site). Every push to `main` redeploys both.

1. Render → **New → Blueprint** → connect GitHub and pick this repository → **Apply**.
2. Render asks for the values marked `sync: false`:

| Service | Variable | Value |
|---|---|---|
| `lostfound-libya-api` | `SUPABASE_URL` | `https://<project>.supabase.co` |
| | `SUPABASE_SERVICE_ROLE_KEY` | Supabase **secret** key (`sb_secret_…`) |
| | `CORS_ORIGINS` | the dashboard URL, e.g. `https://lostfound-libya-dashboard.onrender.com` |
| | `ANTHROPIC_API_KEY` | Claude API key (empty = filters-only matching) |
| `lostfound-libya-dashboard` | `VITE_SUPABASE_URL` | same Supabase URL |
| | `VITE_SUPABASE_ANON_KEY` | Supabase **publishable** key (`sb_publishable_…`) |
| | `VITE_API_URL` | the API URL, e.g. `https://lostfound-libya-api.onrender.com` |

3. If Render gives a service a different URL (name already taken), update `CORS_ORIGINS` / `VITE_API_URL` in the service's **Environment** tab; the dashboard needs a redeploy after `VITE_*` changes because they are baked in at build time.
4. Mobile app: set `API_URL` in `mobile/config.json` to the API URL and rebuild the APK — it then works on any network.
5. Optional: point the Supabase **Send SMS hook** at `https://<api-url>/hooks/send-sms`.

Free plan note: the API sleeps after ~15 minutes without traffic and takes up to a minute to wake. Open `/health` shortly before a demo.

## Development notes

- **Windows + VS Code terminal:** if `npm test` fails with *"Cannot read properties of undefined (reading 'config')"*, the terminal started in `c:\…` (lower-case drive). Vitest then loads twice. Run it from a terminal whose path starts with upper-case `C:\`.
- Matching runs in an in-process background queue. Pending jobs are recovered on restart.
- Out of scope for v1 (per the proposal): iOS, OCR, government/police integration, user reliability rating, fully autonomous AI verification agent.
