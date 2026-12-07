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
