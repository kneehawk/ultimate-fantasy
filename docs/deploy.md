# Put the app online (free)

Everything here uses free plans: Vercel for the web app and Neon for the
database. Stats come from ESPN's public feed, which needs no account.
About 10 minutes.

## 1. Create the Vercel project

1. Sign in at [vercel.com](https://vercel.com) with GitHub (Hobby plan, free).
2. **Add New → Project**, pick `kneehawk/ultimate-fantasy`, **Import**.
3. Set **Root Directory** to `apps/web`. Leave the framework as Next.js and the
   build settings alone (`apps/web/vercel.json` sets them).
4. Under **Environment Variables** add `CRON_SECRET` with any long random
   string (for example, run `openssl rand -hex 32` on your Mac and paste the output).
5. Click **Deploy**. This first deploy fails because there's no database yet. That's expected.

## 2. Add the database

1. In the Vercel project, open **Storage → Create Database → Neon** (free
   tier). Pick a US East region and connect it to the project for all
   environments. Vercel adds `DATABASE_URL` for you.
2. Open **Deployments**, click the **⋯** on the latest one, and choose **Redeploy**.
   The build creates the tables before it builds the app.

## 3. Load stats and play

1. Open the site, create an account, create a league, and press **Load stats**
   on the League tab. The first load backfills the season so far, so press it
   again until it stops saying days are left (two or three presses).
2. Share the invite link. When everyone has joined, start the draft.

After that, a Vercel cron job refreshes stats every morning at 5 AM ET, and anyone in a
league can press **Refresh stats** for live numbers during games.

## Switching to balldontlie later

ESPN's feed is unofficial and could change. To switch to the paid official API, set
`STATS_PROVIDER=balldontlie` and `STATS_API_KEY` (NBA ALL-STAR plan or higher)
in Vercel and redeploy. Player ids differ between feeds, so switch before a
season's draft, not during it.
