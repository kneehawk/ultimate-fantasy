import {
  boolean, date, index, integer, jsonb, numeric, pgEnum, pgTable, primaryKey, text, timestamp, unique, uniqueIndex, uuid,
} from 'drizzle-orm/pg-core';
import type { LeagueSettings, Sport, StatLine } from '@uf/core';

export const sportEnum = pgEnum('sport', ['NFL', 'NHL', 'NBA', 'MLB', 'WNBA']);
export const draftStatusEnum = pgEnum('draft_status', ['scheduled', 'live', 'complete']);
export const gameStatusEnum = pgEnum('game_status', ['scheduled', 'in_progress', 'final', 'postponed']);

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull().unique(),
  displayName: text('display_name').notNull(),
  /** scrypt hash, "salt:hash" in hex. */
  passwordHash: text('password_hash').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Sign-in sessions. Only a SHA-256 of the cookie token is stored. */
export const sessions = pgTable('sessions', {
  tokenHash: text('token_hash').primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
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
}, (t) => [unique('teams_league_owner').on(t.leagueId, t.ownerId)]);

/** Players across all four sports; providerId is "<SPORT>:<feed id>". */
export const players = pgTable('players', {
  id: uuid('id').primaryKey().defaultRandom(),
  sport: sportEnum('sport').notNull(),
  providerId: text('provider_id').notNull().unique(),
  fullName: text('full_name').notNull(),
  proTeam: text('pro_team'),
  positions: text('positions').array().notNull(),
  injuryStatus: text('injury_status'),
  active: boolean('active').notNull().default(true),
});

/**
 * Roster history. A row says a team held a player in a slot ('BN', 'IR' or a
 * starting slot code) from fromDate up to, not including, toDate. The current
 * roster is the rows with no toDate. Scoring for a day uses the rows covering
 * that day, so lineup changes never rewrite past results.
 */
export const rosterSpots = pgTable('roster_spots', {
  id: uuid('id').primaryKey().defaultRandom(),
  leagueId: uuid('league_id').notNull().references(() => leagues.id),
  teamId: uuid('team_id').notNull().references(() => teams.id),
  playerId: uuid('player_id').notNull().references(() => players.id),
  sport: sportEnum('sport').notNull(),
  slot: text('slot').notNull(),
  fromDate: date('from_date').notNull(),
  toDate: date('to_date'),
}, (t) => [
  index('roster_spots_team').on(t.teamId),
  index('roster_spots_league_player').on(t.leagueId, t.playerId),
]);

/** One snake draft per sport per league, held just before that sport's season. */
export const drafts = pgTable('drafts', {
  id: uuid('id').primaryKey().defaultRandom(),
  leagueId: uuid('league_id').notNull().references(() => leagues.id),
  sport: sportEnum('sport').notNull(),
  status: draftStatusEnum('status').notNull().default('scheduled'),
  startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
  /** Team ids in round-1 order. */
  order: uuid('order').array().notNull(),
  rounds: integer('rounds').notNull(),
  secondsPerPick: integer('seconds_per_pick').notNull().default(90),
  /** When the team on the clock gets auto-picked. Null unless live. */
  pickDeadline: timestamp('pick_deadline', { withTimezone: true }),
}, (t) => [unique('drafts_league_sport').on(t.leagueId, t.sport)]);

export const draftPicks = pgTable('draft_picks', {
  draftId: uuid('draft_id').notNull().references(() => drafts.id),
  overall: integer('overall').notNull(),
  teamId: uuid('team_id').notNull().references(() => teams.id),
  playerId: uuid('player_id').notNull().references(() => players.id),
  autoPicked: boolean('auto_picked').notNull().default(false),
  pickedAt: timestamp('picked_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.draftId, t.overall] }),
  uniqueIndex('draft_picks_player').on(t.draftId, t.playerId),
]);

/** Pro games, used for the daily lineup lock and for knowing when a day is final. */
export const games = pgTable('games', {
  providerId: text('provider_id').primaryKey(),
  sport: sportEnum('sport').notNull(),
  gameDate: date('game_date').notNull(),
  startsAt: timestamp('starts_at', { withTimezone: true }),
  status: gameStatusEnum('status').notNull(),
  label: text('label').notNull(),
}, (t) => [index('games_sport_date').on(t.sport, t.gameDate)]);

/** One row per player per game, as ingested from the stats provider. */
export const playerGameStats = pgTable('player_game_stats', {
  playerId: uuid('player_id').notNull().references(() => players.id),
  gameId: text('game_id').notNull(),
  gameDate: date('game_date').notNull(),
  stats: jsonb('stats').$type<StatLine>().notNull(),
}, (t) => [
  primaryKey({ columns: [t.playerId, t.gameId] }),
  index('player_game_stats_date').on(t.gameDate),
]);

/** Small key/value store for sync bookkeeping, e.g. which days are fully ingested. */
export const syncState = pgTable('sync_state', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const matchups = pgTable('matchups', {
  id: uuid('id').primaryKey().defaultRandom(),
  leagueId: uuid('league_id').notNull().references(() => leagues.id),
  week: integer('week').notNull(),
  half: integer('half').notNull(),
  homeTeamId: uuid('home_team_id').notNull().references(() => teams.id),
  awayTeamId: uuid('away_team_id').notNull().references(() => teams.id),
  isPlayoff: boolean('is_playoff').notNull().default(false),
}, (t) => [index('matchups_league_week').on(t.leagueId, t.week)]);

/** Final weekly score per team, with the per-sport raw totals behind it. */
export const weeklyScores = pgTable('weekly_scores', {
  leagueId: uuid('league_id').notNull().references(() => leagues.id),
  teamId: uuid('team_id').notNull().references(() => teams.id),
  week: integer('week').notNull(),
  sportTotals: jsonb('sport_totals').$type<Partial<Record<Sport, number>>>().notNull(),
  score: numeric('score', { precision: 8, scale: 2 }).notNull(),
}, (t) => [primaryKey({ columns: [t.leagueId, t.teamId, t.week] })]);

export const tradeStatusEnum = pgEnum('trade_status', ['proposed', 'accepted', 'declined', 'canceled']);

/**
 * A trade offer between two teams in one league. Players can come from any
 * sport, so an NBA player can be traded for NHL players.
 */
export const trades = pgTable('trades', {
  id: uuid('id').primaryKey().defaultRandom(),
  leagueId: uuid('league_id').notNull().references(() => leagues.id),
  proposerTeamId: uuid('proposer_team_id').notNull().references(() => teams.id),
  receiverTeamId: uuid('receiver_team_id').notNull().references(() => teams.id),
  status: tradeStatusEnum('status').notNull().default('proposed'),
  message: text('message'),
  /** Why a trade was canceled automatically, e.g. a player in it changed teams. */
  note: text('note'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  respondedAt: timestamp('responded_at', { withTimezone: true }),
}, (t) => [index('trades_league').on(t.leagueId)]);

export const tradeItems = pgTable('trade_items', {
  tradeId: uuid('trade_id').notNull().references(() => trades.id, { onDelete: 'cascade' }),
  playerId: uuid('player_id').notNull().references(() => players.id),
  /** The team giving the player up. */
  fromTeamId: uuid('from_team_id').notNull().references(() => teams.id),
}, (t) => [primaryKey({ columns: [t.tradeId, t.playerId] })]);
