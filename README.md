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
     ├─ 2. Filtering    SQL match_candidates(): opposite type, same category, ≤ 25 km (PostGIS), date window
     │                  + deterministic filter score (distance, time, colour, brand, shared words)
     ├─ 3. AI scoring   Claude Haiku scores the shortlist 0–100 with a one-line reason
     └─ 4. Final score  0.65 × AI + 0.35 × filters ≥ 60 → match stored → push (FCM) + in-app notification
```

**The AI proposes and people decide.** The AI never sees the finder's confidential verification detail and never approves a handover. Ownership is verified when a claimant answers the finder's private question. The finder or an admin compares the answer and decides. Only then does a private chat open, and phone numbers stay hidden throughout.

### Features by module (MoSCoW)

| Module | Status |
|---|---|
| Accounts: phone-number OTP (SMS hook), profile | Must ✅ |
| Reports: photos (compressed), category, colour, brand, date, GPS/map location, city | Must ✅ |
| Search & filters, OpenStreetMap map (bounding-box loading) | Must ✅ |
| AI matching: extraction → filters → AI score → hybrid score | Must ✅ |
| Notifications: FCM push + in-app inbox (match, approval/rejection, claims, messages, status) | Must ✅ |
| Admin: report review, user block/role, flagged content, stats by city/item, map | Must ✅ |
| AI-assisted smart search with clarifying questions (never reveals hidden details) | Could ✅ |
| In-app messaging (phone numbers masked) | Could ✅ |
| Full recovery workflow: claim → verify → chat → returned | Could ✅ |
| Evaluation: Precision / Recall / F1 / response time, filters vs Haiku vs hybrid | ✅ |

Safety measures: private photo bucket with signed URLs, photos in the `documents` category are not sent to the AI, AI output is validated against a schema, daily rate limits on reports, claims and smart search, report flagging, and a blocked user's posts are hidden.

---

## 1. Supabase

1. Create a project at supabase.com.
2. **SQL editor** → run [supabase/migrations/0001_init.sql](supabase/migrations/0001_init.sql). It creates the tables, PostGIS, RLS policies, the `report-photos` bucket and the stats and matching functions.
3. **Authentication → Providers → Phone**: enable phone sign-in.
4. **Authentication → Hooks → Send SMS hook**: type *HTTPS*, URL `https://<your-api-host>/hooks/send-sms`. Generate a secret and copy it into `SMS_HOOK_SECRET`. While developing locally, expose the backend with a tunnel (e.g. `cloudflared tunnel --url http://localhost:4000`). Without an SMS gateway configured, the OTP is printed in the backend console. Supabase *test phone numbers* (Auth → Providers → Phone) also work without any SMS.
5. **Admin account**: Authentication → Users → *Add user* (e-mail + password, auto-confirm), then run [supabase/admin_setup.sql](supabase/admin_setup.sql) with that e-mail.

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
| `GET /reports` `?type&category&city&q&from&to&bbox` | Published reports |
| `POST /reports` · `GET/PATCH/DELETE /reports/:id` · `GET /reports/mine` | Report CRUD |
| `GET /reports/:id/matches` · `POST /matches/:id/confirm\|dismiss` | AI matches for my report |
| `POST /search/smart` | AI-assisted smart search (text/photo + answers) |
| `POST /reports/:id/flag` | Report suspicious content |
| `POST /reports/:id/claims` · `GET /claims/incoming\|mine` · `POST /claims/:id/decision\|returned\|cancel` | Ownership verification & recovery |
| `GET/POST /conversations` · `GET/POST /conversations/:id/messages` | Private chat |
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

Pages: overview statistics (reports over time, most lost items, by city), report review with AI analysis and moderation, map, AI matches, ownership claims, flagged content, and users (block/unblock, admin role).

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

Screens: phone OTP sign-in, profile, browse/search with filters, map, report form (camera/gallery, compression, map picker, GPS, private verification detail), report detail (AI summary, matches, claim, contact, flag), smart search with clarifying questions, messages/chat, claims, notifications, profile.

## Development notes

- **Windows + VS Code terminal:** if `npm test` fails with *"Cannot read properties of undefined (reading 'config')"*, the terminal started in `c:\…` (lower-case drive). Vitest then loads twice. Run it from a terminal whose path starts with upper-case `C:\`.
- Matching runs in an in-process background queue. Pending jobs are recovered on restart.
- Out of scope for v1 (per the proposal): iOS, OCR, government/police integration, user reliability rating, fully autonomous AI verification agent.
