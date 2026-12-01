import {
  boolean, date, integer, jsonb, numeric, pgEnum, pgTable, primaryKey, text, timestamp, uuid,
} from 'drizzle-orm/pg-core';
import type { LeagueSettings, StatLine } from '@uf/core';

export const sportEnum = pgEnum('sport', ['NFL', 'NHL', 'NBA', 'MLB']);
export const draftStatusEnum = pgEnum('draft_status', ['scheduled', 'live', 'complete']);

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull().unique(),
  displayName: text('display_name').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const leagues = pgTable('leagues', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  commissionerId: uuid('commissioner_id').notNull().references(() => users.id),
  /** Versioned settings document; see LeagueSettings in @uf/core. */
  settings: jsonb('settings').$type<LeagueSettings>().notNull(),
  inviteCode: text('invite_code').notNull().unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Audit log of settings changes after the season starts. */
export const settingsChanges = pgTable('settings_changes', {
  id: uuid('id').primaryKey().defaultRandom(),
  leagueId: uuid('league_id').notNull().references(() => leagues.id),
  changedBy: uuid('changed_by').notNull().references(() => users.id),
  before: jsonb('before').$type<LeagueSettings>().notNull(),
  after: jsonb('after').$type<LeagueSettings>().notNull(),
  changedAt: timestamp('changed_at', { withTimezone: true }).notNull().defaultNow(),
});

export const teams = pgTable('teams', {
  id: uuid('id').primaryKey().defaultRandom(),
  leagueId: uuid('league_id').notNull().references(() => leagues.id),
  ownerId: uuid('owner_id').notNull().references(() => users.id),
  name: text('name').notNull(),
  waiverPriority: integer('waiver_priority').notNull(),
});

/** Players across all four sports; providerId is the stats feed's stable id. */
export const players = pgTable('players', {
  id: uuid('id').primaryKey().defaultRandom(),
  sport: sportEnum('sport').notNull(),
  providerId: text('provider_id').notNull().unique(),
  fullName: text('full_name').notNull(),
  proTeam: text('pro_team'),
  positions: text('positions').array().notNull(),
  injuryStatus: text('injury_status'),
});

/** Which team holds which player. slot is a starting slot code, 'BN' or 'IR'. */
export const rosterSpots = pgTable('roster_spots', {
  teamId: uuid('team_id').notNull().references(() => teams.id),
  playerId: uuid('player_id').notNull().references(() => players.id),
  sport: sportEnum('sport').notNull(),
  slot: text('slot').notNull(),
  acquiredAt: timestamp('acquired_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.teamId, t.playerId] })]);

/** One snake draft per sport per league, held just before that sport's season. */
export const drafts = pgTable('drafts', {
  id: uuid('id').primaryKey().defaultRandom(),
  leagueId: uuid('league_id').notNull().references(() => leagues.id),
  sport: sportEnum('sport').notNull(),
  status: draftStatusEnum('status').notNull().default('scheduled'),
  startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
  /** Team ids in round-1 order. */
  order: uuid('order').array().notNull(),
  secondsPerPick: integer('seconds_per_pick').notNull().default(90),
});

export const draftPicks = pgTable('draft_picks', {
  draftId: uuid('draft_id').notNull().references(() => drafts.id),
  overall: integer('overall').notNull(),
  teamId: uuid('team_id').notNull().references(() => teams.id),
  playerId: uuid('player_id').references(() => players.id),
  autoPicked: boolean('auto_picked').notNull().default(false),
  pickedAt: timestamp('picked_at', { withTimezone: true }),
}, (t) => [primaryKey({ columns: [t.draftId, t.overall] })]);

/** One row per player per game, as ingested from the stats provider. */
export const playerGameStats = pgTable('player_game_stats', {
  playerId: uuid('player_id').notNull().references(() => players.id),
  gameId: text('game_id').notNull(),
  gameDate: date('game_date').notNull(),
  stats: jsonb('stats').$type<StatLine>().notNull(),
}, (t) => [primaryKey({ columns: [t.playerId, t.gameId] })]);

export const matchups = pgTable('matchups', {
  id: uuid('id').primaryKey().defaultRandom(),
  leagueId: uuid('league_id').notNull().references(() => leagues.id),
  week: integer('week').notNull(),
  half: integer('half').notNull(),
  homeTeamId: uuid('home_team_id').notNull().references(() => teams.id),
  awayTeamId: uuid('away_team_id').notNull().references(() => teams.id),
  isPlayoff: boolean('is_playoff').notNull().default(false),
});

/** Final weekly score per team, with the per-sport raw totals behind it. */
export const weeklyScores = pgTable('weekly_scores', {
  leagueId: uuid('league_id').notNull().references(() => leagues.id),
  teamId: uuid('team_id').notNull().references(() => teams.id),
  week: integer('week').notNull(),
  sportTotals: jsonb('sport_totals').$type<Partial<Record<'NFL' | 'NHL' | 'NBA' | 'MLB', number>>>().notNull(),
  score: numeric('score', { precision: 8, scale: 2 }).notNull(),
}, (t) => [primaryKey({ columns: [t.leagueId, t.teamId, t.week] })]);
