const day = (value) => String(value || '').slice(0, 10)

// Hidden results from games actually played still count. Future administrative
// awards, postponements and cancellations cannot serve a suspension.
export function servedFixtures(fixtures, teamId, startDate, throughDate) {
  if (!teamId || !startDate || !throughDate) return []
  return fixtures.filter((fixture) => fixture.status === 'played'
    && day(fixture.fixture_date) > day(startDate)
    && day(fixture.fixture_date) <= day(throughDate)
    && (fixture.home_team_id === teamId || fixture.away_team_id === teamId))
}

// Keep the recorded decision after completion, but allow a later offence to
// generate a new ban. An old decision must not exempt a player permanently.
export function hasRecordedDecision(suspensions, playerId, offenceDate) {
  if (!playerId || !offenceDate) return false
  return suspensions.some((ban) => ban.player?.id === playerId
    && day(ban.start_date || ban.created_at) >= day(offenceDate))
}

// A paused balance is frozen. On return, only fixtures after registration count,
// in addition to the games legitimately served before the player left.
export function suspensionServedFixtures(fixtures, suspension, throughDate) {
  if (suspension.paused_at) return []
  if (!suspension.resume_from) return servedFixtures(fixtures, suspension.team?.id || suspension.team_id, suspension.start_date || suspension.created_at, throughDate)
  const teamId = suspension.team?.id || suspension.team_id
  return fixtures.filter(f => f.status === 'played'
    && (f.home_team_id === teamId || f.away_team_id === teamId)
    && Date.parse(f.fixture_date) > Date.parse(suspension.resume_from)
    && Date.parse(f.fixture_date) <= Date.parse(throughDate))
}

export function suspensionGamesServed(fixtures, suspension, throughDate) {
  if (suspension.paused_at) return Number(suspension.served_before_pause || 0)
  const games = suspensionServedFixtures(fixtures, suspension, throughDate).length
  if (suspension.resume_from) return Number(suspension.served_before_pause || 0) + games
  return suspension.team?.id || suspension.team_id ? games : Number(suspension.games_served || 0)
}
