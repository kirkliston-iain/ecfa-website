import assert from 'node:assert/strict'
import { servedFixtures, hasRecordedDecision } from '../src/utils/suspensionProgress.js'
const fixtures = ['2026-10-24', '2026-10-31', '2026-11-14', '2026-11-28', '2026-12-05', '2027-04-24'].map((fixture_date) => ({ fixture_date, status: 'played', home_team_id: 'team' }))
fixtures[3].hidden_from_public = true
fixtures.push({ fixture_date: '2026-11-21', status: 'postponed', home_team_id: 'team' })
assert.equal(servedFixtures(fixtures, 'team', '2026-10-17', '2026-12-05').length, 5)
assert.equal(servedFixtures(fixtures, 'team', '2026-10-17', '2026-11-28').length, 4)
assert.equal(servedFixtures(fixtures, 'team', '2026-11-29', '2026-12-05').length, 1)
assert.equal(servedFixtures(fixtures, null, '2026-10-17', '2026-12-05').length, 0)
for (const status of ['active', 'served']) {
  const decisions = [{ player: { id: 'player' }, created_at: '2026-10-17T15:45:00Z', status, games_banned: 5 }]
  assert.equal(hasRecordedDecision(decisions, 'player', '2026-10-17'), true)
  assert.equal(hasRecordedDecision(decisions, 'player', '2026-12-12'), false)
  assert.equal(hasRecordedDecision(decisions, 'other', '2026-10-17'), false)
}
console.log('Suspension regression checks passed')

const { suspensionGamesServed, suspensionServedFixtures } = await import('../src/utils/suspensionProgress.js')
const returnedFixtures = [
  { status: 'played', fixture_date: '2026-12-12T10:00:00Z', home_team_id: 'new' },
  { status: 'played', fixture_date: '2026-12-19T10:00:00Z', home_team_id: 'new' },
  { status: 'postponed', fixture_date: '2026-12-26T10:00:00Z', home_team_id: 'new' },
  { status: 'played', fixture_date: '2027-01-02T10:00:00Z', away_team_id: 'new' },
]
const frozen = { paused_at: '2026-12-05T12:00:00Z', served_before_pause: 2, team_id: 'new', games_banned: 5 }
assert.equal(suspensionGamesServed(returnedFixtures, frozen, '2027-01-03T00:00:00Z'), 2)
assert.deepEqual(suspensionServedFixtures(returnedFixtures, frozen, '2027-01-03T00:00:00Z'), [])
const resumed = { ...frozen, paused_at: null, resume_from: '2026-12-19T09:00:00Z' }
assert.equal(suspensionGamesServed(returnedFixtures, resumed, '2027-01-03T00:00:00Z'), 4)
assert.equal(suspensionServedFixtures(returnedFixtures, resumed, '2027-01-03T00:00:00Z').length, 2)
assert.equal(suspensionGamesServed(returnedFixtures, { ...resumed, resume_from: '2026-12-19T11:00:00Z' }, '2027-01-03T00:00:00Z'), 3)
console.log('Paused and resumed suspension checks passed')
