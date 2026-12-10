// Which team goes with which players. A team has a roster of 2 or 4; a side fields 1 or 2 of them.
import type { Team } from "./match";

export type RosterTeam = Team & { players: string[] };

/** Teams that include every one of these players. */
export const teamsWith = (teams: RosterTeam[], chosen: string[]) =>
  chosen.length ? teams.filter((t) => chosen.every((id) => t.players.includes(id))) : [];

/**
 * The team to fill in for a side once all its players are chosen: the only team made of exactly
 * those players, or else the only team that includes them. Null when there is none or more than one.
 */
export function autoTeam(teams: RosterTeam[], chosen: string[], sideSize: number): RosterTeam | null {
  // Singles players are not tagged with their team unless it is picked on purpose.
  if (sideSize < 2 || chosen.length !== sideSize) return null;
  const including = teamsWith(teams, chosen);
  const exact = including.filter((t) => t.players.length === sideSize);
  const best = exact.length ? exact : including;
  return best.length === 1 ? best[0] : null;
}

/**
 * Players to put in a side's boxes when its team is picked. A roster that fits exactly fills them;
 * a bigger one keeps whoever is already chosen from it and leaves the rest to pick.
 */
export function slotsFor(team: RosterTeam, current: string[], sideSize: number): string[] {
  if (team.players.length === sideSize) return [...team.players];
  const kept = current.filter((id) => team.players.includes(id));
  return Array.from({ length: sideSize }, (_, i) => kept[i] ?? "");
}
