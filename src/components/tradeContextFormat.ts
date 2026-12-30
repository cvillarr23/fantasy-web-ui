export function tradeContextTeamName(
  context: import('../api/types').LeagueTradeContext, teamId: string,
): string {
  return context.teams[teamId]?.name || `Team ${teamId}`
}
