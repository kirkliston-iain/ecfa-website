import assert from 'node:assert/strict'
import { isAppointmentFixture, currentFixtureAllocations } from '../src/utils/appointmentFixtures.mjs'
import { withdrawalAwardIds } from '../src/utils/withdrawalAwards.mjs'
import { matchReferees } from '../src/utils/appointmentMatching.js'

const live = Array.from({ length: 4 }, (_, i) => ({ id: `live-${i}`, hidden_from_public: false }))
const award = { id: withdrawalAwardIds[1], hidden_from_public: true }
const fixtures = [...live, award].filter(isAppointmentFixture)
assert.equal(fixtures.length, 4)
assert.equal(isAppointmentFixture({ ...award, hidden_from_public: false }), false)
assert.equal(isAppointmentFixture({ id: 'other-hidden', hidden_from_public: true }), false)
const saved = [...live, award].map(f => ({ fixtureId: f.id, referee: f.id }))
assert.deepEqual(currentFixtureAllocations(saved, fixtures), saved.slice(0, 4))
assert.deepEqual(currentFixtureAllocations(saved, []), [])
const candidates = new Map(fixtures.map(f => [f.id, live.map((_, i) => ({ referee: { name: `Ref ${i}` } }))]))
const result = matchReferees(fixtures, candidates)
assert.equal(result.size, 4)
assert.equal(result.has(award.id), false)
assert.equal(new Set(result.values()).size, 4)
console.log('Appointment exclusions and four-game allocation passed')
