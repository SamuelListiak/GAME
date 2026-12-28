import test from 'node:test'
import assert from 'node:assert/strict'
import { initialProfile } from '../server/garage.js'
import { validProfile } from '../server/profile.js'
test('profile validation rejects malformed balances, garages and inventory', () => {
  const b = initialProfile('Test')
  assert.ok(validProfile(b))
  for (const field of [
    { cash: -1 },
    { active: 3 },
    { bag: [6] },
    { stock: [{ part: 'tow', tier: 2 }] },
    { drops: [{ part: 'body', tier: 1, from: 0 }] },
    { cars: [null] },
    { sign: '<' },
    { records: { 1: { seconds: -1, medal: 1 } } },
  ]) {
    assert.equal(validProfile({ ...b, ...field }), false)
  }
})
