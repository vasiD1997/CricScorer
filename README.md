# Society Cricket Scorer

Private cricket scoring web app: ball-by-ball scoring, single batting (no partnerships), retire/revive,
tournaments with auto-generated fixtures, friendly matches, history, and an admin dashboard.
Frontend is plain HTML; all rules run in a Vercel serverless function (`api/act.js`) backed by Supabase.

## Files
| File | Purpose |
|---|---|
| `index.html` | The app screens |
| `engine.js` | Cricket rules, shared by server and browser |
| `api/act.js` | Server: sign-in, permissions, scoring validation, stats |
| `package.json` | Server dependency (`@supabase/supabase-js`) |
| `supabase.sql` | Creates the locked database table (run once in Supabase) |
| `vercel.json` | Security headers |
| `.env.example` | Names of the settings Vercel needs |

## Setup
1. **Supabase**: create a project, open *SQL Editor*, paste `supabase.sql`, *Run*.
   From *Project Settings > API Keys* copy the **Project URL** and the **secret** key.
2. **GitHub**: push this folder to a repository (keep `api/act.js` inside the `api` folder).
3. **Vercel**: *Add New > Project*, import the repo, then add these Environment Variables:
   `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `SESSION_SECRET` (20+ random characters), `ADMIN_PASSWORD` (8+ characters).
   Deploy (or redeploy after adding variables).
4. Open the Vercel link and sign in as `admin` with `ADMIN_PASSWORD`. Use the **Admin** tab to add members.

## Notes
- Only the admin can create users. There is no public sign-up, and nothing is visible before sign-in.
- The Supabase **secret** key must only be stored in Vercel settings, never in code or the browser.
- Backup: in Supabase *Table Editor > app_data*, export the `main` row regularly.
- Lost admin password: delete the `main` row in `app_data` (this resets all data), then sign in again as `admin`.
- Scores refresh about every 3 seconds. Updating the app: edit files in GitHub; Vercel redeploys automatically.
