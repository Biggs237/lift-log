# Lift Log (jeremy-lift-log)

Mobile-first dumbbell workout logger. Static frontend (index.html, app.js, styles.css, program.js, posture.js, hips.js) + Vercel Node functions in /api.

- Production: https://jeremy-lift-log.vercel.app
- Vercel project: jeremy-lift-log (team grok237, Hobby plan)
- Storage: Vercel Blob store `jeremy-lift-log-blob` (store_w815P2rwd3pbL84x, private, iad1), single JSON doc `lift-log/data.json`
- Env vars: LIFT_TOKEN (shared secret), BLOB_READ_WRITE_TOKEN (auto-added by the Blob store)
- Token stored on the box at /workspace/.secrets/lift-log-token

## API (auth: `Authorization: Bearer <token>`, `x-lift-token: <token>`, or `?token=<token>`)
- GET    /api/sessions[?since=YYYY-MM-DD&day=1-3&limit=N]  all sessions, newest first
- GET    /api/summary   totals, per-exercise bests (max weight, best set, est. 1RM), last sets, progression hints, top-set history
- POST   /api/sessions  {date, day, rpe?, note?, exercises:[{key, sets:[{weight, reps}]}], id?}  (same id = replace)
- DELETE /api/sessions?id=<id>
- GET    /api/posture   checks by date: `{ days: { "YYYY-MM-DD": { daily, lifting } } }` (no sessions)
- POST   /api/posture   `{ date, daily:[keys], lifting:[keys] }` replaces that day; both arrays empty clears it
- GET    /api/hips      checks by date: `{ days: { "YYYY-MM-DD": { daily, lifting } } }` (no sessions)
- POST   /api/hips      `{ date, daily:[keys], lifting:[keys] }` replaces that day; both arrays empty clears it

Posture checks are stored on the same blob document under `posture`. Hip checks are stored under `hips`. `/api/sessions` and `/api/summary` only read and write `sessions`.

Program: 3-day full-body (Full Body A/B/C, 3x8-12). Exercise keys are in program.js; old sessions (incl. day 4 and retired exercise keys from the earlier 4-day upper/lower plan) stay in storage and still list in history. Weights in lb, capped at 52.

## Deploy
Deployed via the Vercel MCP `create_deployment` (inline files / sha refs); no CLI auth on the box.

Auto-deploys from main via Vercel
