import { randomInt } from 'node:crypto';
import { asc, eq, inArray } from 'drizzle-orm';
import { addDays, easternDate, enabledSports, leagueSettings, LIVE_SPORTS, SPORTS, type LeagueSettings, type Sport } from '@uf/core';
import { drafts, leagues, teams, users, type Db } from '@uf/db';
import { upcomingSeason } from '@uf/stats';
import { UserError, assert } from './errors';
import type { SessionUser } from './auth';

/** Validates a commissioner's sport choice and puts it in a stable order. */
export function cleanSports(input: string[]): Sport[] {
  const chosen = SPORTS.filter((s) => input.includes(s));
  assert(chosen.length > 0, 'Pick at least one sport.');
  for (const s of chosen) assert(LIVE_SPORTS.includes(s), `${s} isn’t available yet.`);
  return chosen;
}

/** Settings for a league playing `sports`: scoring from tomorrow to the last of their seasons. */
function settingsFor(name: string, sports: Sport[], teamCount: number, now: Date): LeagueSettings {
  const today = easternDate(now);
  const end = sports.map((s) => upcomingSeason(s, today)[1]).sort().at(-1)!;
  // seasonStart is provisional; it moves to the day after the first draft finishes.
  return leagueSettings(name, sports, teamCount, addDays(today, 1), end);
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newInviteCode = () => Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');

const cleanName = (s: string, what: string) => {
  const v = s.trim().replace(/\s+/g, ' ');
  assert(v.length >= 2 && v.length <= 40, `${what} must be 2 to 40 characters.`);
  return v;
};

export async function createLeague(
  db: Db,
  user: SessionUser,
  input: { name: string; teamCount: number; teamName: string; sports: string[] },
  now = new Date(),
) {
  const name = cleanName(input.name, 'League name');
  const teamName = cleanName(input.teamName, 'Team name');
  const teamCount = Math.trunc(input.teamCount);
  assert(teamCount >= 2 && teamCount <= 16, 'Leagues have 2 to 16 teams.');
  const settings = settingsFor(name, cleanSports(input.sports), teamCount, now);

  return db.transaction(async (tx) => {
    const [league] = await tx
      .insert(leagues)
      .values({ name, commissionerId: user.id, settings, inviteCode: newInviteCode() })
      .returning();
    await tx.insert(teams).values({ leagueId: league!.id, ownerId: user.id, name: teamName, waiverPriority: 1 });
    return league!;
  });
}

export async function joinLeague(db: Db, user: SessionUser, input: { inviteCode: string; teamName: string }) {
  const code = input.inviteCode.trim().toUpperCase();
  const teamName = cleanName(input.teamName, 'Team name');
  const league = await db.query.leagues.findFirst({ where: eq(leagues.inviteCode, code) });
  if (!league) throw new UserError('No league has that invite code.');
  const members = await db.select().from(teams).where(eq(teams.leagueId, league.id));
  if (members.some((t) => t.ownerId === user.id)) return league;
  const draft = await db.query.drafts.findFirst({ where: eq(drafts.leagueId, league.id) });
  assert(!draft, 'That league has already drafted.');
  assert(members.length < league.settings.teamCount, 'That league is full.');
  assert(!members.some((t) => t.name.toLowerCase() === teamName.toLowerCase()), 'Another team already has that name.');
  await db.insert(teams).values({ leagueId: league.id, ownerId: user.id, name: teamName, waiverPriority: members.length + 1 });
  return league;
}

/** Commissioner changes which sports the league plays. Locked once any draft starts. */
export async function setLeagueSports(db: Db, user: SessionUser, leagueId: string, sports: string[], now = new Date()) {
  const league = await db.query.leagues.findFirst({ where: eq(leagues.id, leagueId) });
  assert(league, 'League not found.');
  assert(league.commissionerId === user.id, 'Only the commissioner can change sports.');
  const started = await db.query.drafts.findFirst({ where: eq(drafts.leagueId, leagueId) });
  assert(!started, 'Sports are locked once the first draft starts.');
  const settings = settingsFor(league.name, cleanSports(sports), league.settings.teamCount, now);
  await db.update(leagues).set({ settings }).where(eq(leagues.id, leagueId));
  return settings;
}

export async function leagueByInvite(db: Db, code: string) {
  return db.query.leagues.findFirst({ where: eq(leagues.inviteCode, code.trim().toUpperCase()) });
}

export async function myLeagues(db: Db, userId: string) {
  const mine = await db.select({ leagueId: teams.leagueId, teamName: teams.name }).from(teams).where(eq(teams.ownerId, userId));
  if (mine.length === 0) return [];
  const ls = await db.select().from(leagues).where(inArray(leagues.id, mine.map((m) => m.leagueId)));
  return ls.map((l) => ({ ...l, teamName: mine.find((m) => m.leagueId === l.id)!.teamName }));
}

/** A league with its teams, for a member. Throws if the user isn't in it. */
export async function loadLeague(db: Db, leagueId: string, userId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(leagueId)) throw new UserError('League not found.');
  const league = await db.query.leagues.findFirst({ where: eq(leagues.id, leagueId) });
  if (!league) throw new UserError('League not found.');
  const leagueTeams = await db
    .select({ id: teams.id, name: teams.name, ownerId: teams.ownerId, ownerName: users.displayName })
    .from(teams)
    .innerJoin(users, eq(users.id, teams.ownerId))
    .where(eq(teams.leagueId, leagueId))
    .orderBy(asc(teams.waiverPriority));
  const myTeam = leagueTeams.find((t) => t.ownerId === userId);
  if (!myTeam) throw new UserError('You’re not in this league.');
  const leagueDrafts = await db.select().from(drafts).where(eq(drafts.leagueId, leagueId));
  const sports = enabledSports(league.settings);
  return {
    league,
    teams: leagueTeams,
    myTeam,
    sports,
    drafts: leagueDrafts,
    draftFor: (sport: Sport) => leagueDrafts.find((d) => d.sport === sport) ?? null,
    /** True once any sport has finished drafting: matchups and standings exist from then on. */
    seasonStarted: leagueDrafts.some((d) => d.status === 'complete'),
    /** Sports can change and teams can join until the first draft starts. */
    locked: leagueDrafts.length > 0,
    isCommissioner: league.commissionerId === userId,
  };
}
export type LoadedLeague = Awaited<ReturnType<typeof loadLeague>>;
