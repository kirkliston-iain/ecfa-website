import { isPublicMatch } from './withdrawalAwards.mjs'

// Awarded results remain in standings but never consume an official or a pitch.
export function isAppointmentFixture(fixture) {
  return fixture.hidden_from_public !== true && isPublicMatch(fixture)
}

export function currentFixtureAllocations(rows, fixtures) {
  const ids = new Set(fixtures.map(fixture => fixture.id))
  return (rows || []).filter(row => row && ids.has(row.fixtureId))
}
