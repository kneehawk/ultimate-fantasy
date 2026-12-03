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
| `packages/stats` | Stats provider interface plus an offline fixture provider. Real feeds (e.g. balldontlie) plug in here. |
| `apps/web` | Next.js web app. |
| `apps/mobile` | Expo (React Native) app for iOS and Android. |

## Getting started

Requires Node 22 and pnpm 10.

```sh
pnpm install
pnpm --filter @uf/core test     # domain tests
pnpm --filter @uf/web dev       # web app on http://localhost:3000
pnpm --filter @uf/mobile start  # Expo dev server; open in Expo Go
```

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
