# Ultimate Fantasy

One fantasy league across the NFL, NHL, NBA and MLB. The season runs from
September 1 to the end of the MLB regular season, split into two halves with a
champion each. Matchups are weekly head-to-head with total points as the
tiebreaker, and each sport has its own snake draft just before its season.

## Layout

| Path | What it is |
| --- | --- |
| `packages/core` | Pure TypeScript domain logic: settings and presets, season calendar, scoring and cross-sport normalization, schedules, standings, snake drafts. Fully unit-tested. |
| `packages/db` | Postgres schema (Drizzle ORM) for users, leagues, teams, players, rosters, drafts, stats, matchups and weekly scores. |
| `packages/stats` | Stats provider interface with ESPN (free, default), balldontlie (paid) and offline fixture adapters. |
| `packages/server` | App logic on top of the db: accounts, leagues, live draft, rosters and lineups, scoring, stats sync. Integration-tested against an in-memory Postgres (PGlite). |
| `apps/web` | Next.js web app: sign-in, leagues, draft room, lineups, free agents, matchups, standings. |
| `apps/mobile` | Expo (React Native) app for iOS and Android. |

## Getting started

Requires Node 22 and pnpm 10.

```sh
pnpm install
pnpm test                       # all tests
pnpm --filter @uf/web dev       # web app on http://localhost:3000
pnpm --filter @uf/mobile start  # Expo dev server; open in Expo Go
```

Locally you need nothing else: without `DATABASE_URL` the app stores data in
an embedded Postgres (PGlite) under `apps/web/.data/`, and stats come from
ESPN's free feed. For offline work, run with `STATS_PROVIDER=fixture` to get
made-up players and stats.

## What works today

NBA, NHL and WNBA are live. The commissioner picks which sports a league
plays and can change them until the first draft starts. Each sport has its own
live snake draft (auto-picks when the clock runs out; the commissioner can
pick for absent teams). Managers set daily lineups per sport (locked at that
sport's first game of the day), add and drop free agents, and trade players
across sports with other teams. Weekly head-to-head scores combine sports by
z-score, so each sport counts equally, and a sport sits out weeks it has no
games (WNBA in winter). Stats refresh daily via Vercel Cron and on demand.

Not yet: NFL and MLB, waivers (free agents are first come, first served),
playoffs, the two-halves split, trade vetoes, and the mobile app (still the
demo screen).

To deploy, see [docs/deploy.md](docs/deploy.md).

## Secrets

This repo is public. API keys and database URLs come from environment
variables only: copy `.env.example` to `.env.local` and fill it in. `.env*`
files are git-ignored, and keys are only ever read on the server, never in the
web or mobile bundles.

## How scoring works

Each sport's starters produce raw fantasy points from that sport's scoring
rules. Each week, every sport's totals are standardized across the league
(z-score), weighted by the commissioner's sport weights, and mapped to
`100 + 15z`. Sports with no games that week drop out and the rest are
rescaled, so a baseball-only week in summer still scores normally. Leagues can
switch to plain multipliers instead.

## iOS / TestFlight

See [docs/testflight.md](docs/testflight.md).
