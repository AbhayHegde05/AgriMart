import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  shapeAnalytics,
  sparklineMax,
  seriesBarWidth,
  humanizeMetricKey,
} from '../src/lib/analyticsShape.js'

test('analytics payloads shape into metrics and normalized series', () => {
  const shaped = shapeAnalytics({
    metrics: { gmv: 1200000, verified_farmers: 42, note: 'cached', bad: null },
    series: [
      [{ label: 'Jan', value: 10 }, { label: 'Feb', amount: 20 }],
      { name: 'orders', points: [{ month: 'Jan', total: 5 }, { period: 'Feb', count: 8 }] },
      { label: 'gmv', values: [100, 200, 300] },
      { name: 'empty', points: [] },
    ],
    generated_at: '2027-02-01T00:00:00Z',
  })
  assert.deepEqual(shaped.metrics, [
    { key: 'gmv', value: 1200000 },
    { key: 'verified_farmers', value: 42 },
    { key: 'note', value: 'cached' },
  ])
  assert.deepEqual(shaped.series.map((entry) => entry.name), ['series_1', 'orders', 'gmv'])
  assert.deepEqual(shaped.series[0].points, [
    { label: 'Jan', value: 10 }, { label: 'Feb', value: 20 },
  ])
  assert.deepEqual(shaped.series[1].points, [
    { label: 'Jan', value: 5 }, { label: 'Feb', value: 8 },
  ])
  assert.deepEqual(shaped.series[2].points, [
    { label: '1', value: 100 }, { label: '2', value: 200 }, { label: '3', value: 300 },
  ])
  assert.equal(shaped.generated_at, '2027-02-01T00:00:00Z')
})

test('shapeAnalytics tolerates unusable payloads', () => {
  const empty = shapeAnalytics(null)
  assert.deepEqual(empty.metrics, [])
  assert.deepEqual(empty.series, [])
  assert.equal(empty.generated_at, '')
  const weird = shapeAnalytics({ metrics: [], series: 'nope', generatedAt: 7 })
  assert.deepEqual(weird.series, [])
  assert.equal(weird.generated_at, '7')
})

test('bar widths scale against the largest point across series', () => {
  const shaped = shapeAnalytics({ series: [{ name: 'a', values: [4, 8] }, { name: 'b', values: [16, 300] }] })
  assert.equal(sparklineMax(shaped.series), 300)
  assert.equal(seriesBarWidth({ value: 300 }, 300), 100)
  assert.equal(seriesBarWidth({ value: 100 }, 300), 33)
  assert.equal(seriesBarWidth({ value: 99 }, 0), 0)
  assert.equal(seriesBarWidth({ value: -3 }, 300), 0)
  assert.equal(seriesBarWidth(null, 300), 0)
  assert.equal(sparklineMax(null), 0)
})

test('metric keys humanize as label fallbacks', () => {
  assert.equal(humanizeMetricKey('total_orders'), 'Total Orders')
  assert.equal(humanizeMetricKey('escrow-locked value'), 'Escrow Locked Value')
  assert.equal(humanizeMetricKey(''), '')
})
