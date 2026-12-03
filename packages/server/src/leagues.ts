import { randomInt } from 'node:crypto';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { addDays, easternDate, singleSportLeague, type Sport } from '@uf/core';
import { drafts, leagues, teams, users, type Db } from '@uf/db';
import { SEASON_WINDOWS, seasonYearFor } from '@uf/stats';
import { UserError, assert } from './errors';
import type { SessionUser } from './auth';

/** The one sport new leagues play while the app supports a single live sport. */
export const LIVE_SPORT: Sport = 'NBA';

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
  input: { name: string; teamCount: number; teamName: string },
  now = new Date(),
) {
  const name = cleanName(input.name, 'League name');
  const teamName = cleanName(input.teamName, 'Team name');
  const teamCount = Math.trunc(input.teamCount);
  assert(teamCount >= 2 && teamCount <= 16, 'Leagues have 2 to 16 teams.');
  const today = easternDate(now);
  const [, seasonEnd] = SEASON_WINDOWS[LIVE_SPORT](seasonYearFor(LIVE_SPORT, today));
  // seasonStart is provisional; it moves to the day after the draft finishes.
  const settings = singleSportLeague(name, LIVE_SPORT, teamCount, addDays(today, 1), seasonEnd);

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
  const draft = await db.query.drafts.findFirst({ where: and(eq(drafts.leagueId, leagueId)) });
  return {
    league,
    teams: leagueTeams,
    myTeam,
    draft: draft ?? null,
    isCommissioner: league.commissionerId === userId,
    sport: LIVE_SPORT,
  };
}
export type LoadedLeague = Awaited<ReturnType<typeof loadLeague>>;
