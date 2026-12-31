import { test } from 'node:test'
import assert from 'node:assert/strict'
import { project, unproject, validPoint } from '../src/lib/farmLocation.js'

test('farm pins retain coordinates at each zoom level', () => {
  for (const point of [{ lat: 12.29581, lng: 76.639381 }, { lat: -32.45, lng: -64.123456 }, { lat: 0, lng: 0 }]) {
    for (let z = 3; z <= 19; z++) {
      const { x, y } = project(point, z)
      assert.deepEqual(unproject(x, y, z), point)
    }
  }
})

test('screen offsets and map boundaries', () => {
  const { x, y } = project({ lat: 0, lng: 0 }, 3)
  assert.equal(unproject(x + 256, y, 3).lng, 45)
  assert.ok(unproject(x, y + 1, 3).lat < 0)
  assert.ok(validPoint(unproject(-1, -1, 3)))
  for (const point of [null, {}, { lat: 90, lng: 0 }, { lat: 1, lng: 181 }, { lat: NaN, lng: 0 }]) {
    assert.equal(validPoint(point), false)
  }
})
