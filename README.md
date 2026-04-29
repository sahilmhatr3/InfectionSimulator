# Infection Simulator (Audience Picker)

Static web app: host runs a live room, participants join on the same page, and random “infection” assignments are pushed in real time via **Supabase** (Postgres + Realtime). Designed for classroom or event use (~150 users per room).

## What’s in the repo

| File | Purpose |
|------|---------|
| `index.html` | Single page: join form, student states, host dashboard (after login) |
| `host.js` | All logic: student join, realtime, host controls |
| `style.css` | Layout and theme (mobile-first) |
| `supabase.js` | `SUPABASE_URL` + anon key → `window.supabaseClient` |
| `schema_update.sql` | Adds `student_name` if you migrated from an older DB |
| `instructions.txt` | Full product + schema + behavior spec |

**Hosting:** The UI is static (e.g. **Vercel**). **Supabase** hosts the database and realtime channel—not the HTML.

## Quick start (local)

1. In Supabase SQL Editor, run the schema and RLS block from `instructions.txt`.
2. Set `supabase.js` with your project **URL** and **anon** key (Settings → API).
3. Serve the folder over HTTP (browsers need a normal origin for some APIs):

   ```bash
   cd InfectionSimulator
   python3 -m http.server 8080
   ```

4. Open `http://localhost:8080` (or `/index.html`).

## Roles

- **Participant:** Enter name + 4-character room code → Join. After join, fields lock until **Leave Room**. Sees waiting / infected / clear state from realtime.
- **Host:** Top-right **Host Login** → password `hostlogin` (demo only). Create room, share QR/link, **Infect Now**, then **Reveal Infected** to see names. **Reset Infection** vs **Reset Room** under the QR (each asks for confirmation).

## Join link format

Same deployment URL with query param, for example:

`https://YOUR_DEPLOY_DOMAIN/index.html?room=AB12`

The host dashboard shows the exact link and QR after **Create Room**.

## Deploy (Vercel)

1. Push this directory (or repo) to GitHub.
2. Vercel → **Add New Project** → import repo.
3. Framework: **Other**; Build command: empty; Output: directory containing `index.html` (or project root if only this app).
4. Deploy and test join + host from two devices.

For a **public** GitHub repo, prefer injecting secrets at build time or using a tiny build step that writes env into a generated config—never commit the **service role** key. The **anon** key is intended to be public with RLS.

## Database expectations

- Tables: `rooms`, `participants` with FK `participants.room_code → rooms.code`.
- Column `participants.student_name` for display on host lists.
- Realtime publication includes both tables.
- RLS policies must allow the operations the UI uses, including **DELETE on `rooms`** (create room replaces an existing row for the same code). See `instructions.txt`.

## Behavior summary

| Action | Effect |
|--------|--------|
| Create Room | Deletes participants + room row for that code, inserts fresh room. Second+ click in a session shows a **confirm** before wiping again. |
| Infect Now | Random assignment; does not show infected names until **Reveal Infected**. |
| Reveal Infected | Fetches participants with `status = 'infected'` and lists names. |
| Reset Infection | All in room → `waiting`; keeps rows. |
| Reset Room | Deletes all participants; room → `waiting`. |

Room codes are **4** alphanumeric characters, case-insensitive (normalized to uppercase).

## Limitations

- Host password is **client-side only**; treat as a light gate, not security.
- RLS policies in the template are permissive for demos—tighten before production.

## License

Use and modify as needed for your event or course.
