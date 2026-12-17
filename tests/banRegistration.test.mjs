import assert from 'node:assert/strict'
import { test } from 'node:test'
import { confirmOutstandingBan } from '../src/lib/banRegistration.mjs'
const player = { id: 'player', first_name: 'Connor', last_name: 'Henderson' }
function client(bans, failedTable) {
  return { from(table) {
    const result = { data: table === 'suspensions' ? bans : [], error: table === failedTable ? new Error('unavailable') : null }
    const query = { select: () => query, eq: () => query, then: (resolve) => Promise.resolve(result).then(resolve) }
    return query
  } }
}
test('a paused ban warns with the unserved balance and permits cancellation', async () => {
  let warning = ''
  const result = await confirmOutstandingBan(client([{ reason: 'FAL to referee', games_banned: 5, paused_at: '2026-12-01', served_before_pause: 2 }]), player, text => { warning = text; return false })
  assert.equal(result.allowed, false)
  assert.match(warning, /3 games remaining/)
  assert.match(warning, /notify Liam/)
})
test('a clean registration and a completed ban do not warn', async () => {
  for (const bans of [[], [{ reason: 'Old ban', games_banned: 5, games_served: 5 }]]) {
    const result = await confirmOutstandingBan(client(bans), player, () => assert.fail('Unexpected warning'))
    assert.deepEqual(result, { allowed: true, warned: false })
  }
})
test('registration approval cannot clear a lifetime ban', async () => {
  let message
  const result = await confirmOutstandingBan(client([{ reason: 'Indefinite', is_lifetime: true }]), player, text => { message = text; return true })
  assert.equal(result.warned, true); assert.match(message, /lifetime ban/); assert.match(message, /does not make the player eligible/)
})
test('failed suspension and fixture checks block registration', async () => {
  for (const table of ['suspensions', 'fixtures']) {
    await assert.rejects(confirmOutstandingBan(client([{ games_banned: 5 }], table), player, () => true), /Could not check/)
  }
})
