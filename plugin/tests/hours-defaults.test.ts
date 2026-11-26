import { test } from 'node:test'
import assert from 'node:assert/strict'
import { HoursView } from '../src/html/hours.ts'
import type { WorkbenchUI } from '../src/html/panel.ts'
import type { MissingDay } from '../src/domain/missing-hours.ts'
import type { HoursMonth } from '../src/hours-cache.ts'

const days: MissingDay[] = [
  { date: '2026-11-23', existing: 0, budget: 612, remaining: 612, state: 'missing', reason: 'fixture', attendanceTime: { start: '08:46', end: '21:12' } },
  { date: '2026-11-24', existing: 0, budget: 606, remaining: 606, state: 'missing', reason: 'fixture', attendanceTime: { start: '09:10', end: '21:20' } },
  { date: '2026-11-25', existing: 60, budget: 564, remaining: 504, state: 'partial', reason: 'fixture', attendanceTime: { start: '09:07', end: '20:33' } },
  { date: '2026-11-20', existing: 0, budget: 480, remaining: 480, state: 'missing', reason: 'approval only' },
  { date: '2026-11-21', existing: 0, budget: null, remaining: null, state: 'review', reason: 'fixture' }
]

test('hours defaults: individual and month selection use attendance, preserve edits and fill exact deficits', () => {
  const view = new HoursView({ render() {} } as unknown as WorkbenchUI)
  const state = view as unknown as {
    months: Map<string, HoursMonth>; scan: MissingDay[];
    batchRows: Map<string, { hours: string; start: string }>;
    toggleBatch(date: string): void; selectMonthMissing(): void
  }
  state.months.set('2026-11', { month: '2026-11', savedAt: 1, days })
  state.scan = days
  for (const day of days) state.toggleBatch(day.date)
  assert.deepEqual([...state.batchRows.values()], [
    { hours: '10.2', start: '09:00' }, { hours: '10.1', start: '09:10' },
    { hours: '8.4', start: '09:07' }, { hours: '8', start: '09:00' }
  ])
  state.batchRows.clear()
  state.batchRows.set('2026-11-24', { hours: '1.1', start: '10:05' })
  state.selectMonthMissing()
  assert.deepEqual(state.batchRows.get('2026-11-24'), { hours: '1.1', start: '10:05' })
  assert.deepEqual(state.batchRows.get('2026-11-23'), { hours: '10.2', start: '09:00' })
  assert.deepEqual(state.batchRows.get('2026-11-25'), { hours: '8.4', start: '09:07' })
  assert.deepEqual(state.batchRows.get('2026-11-20'), { hours: '8', start: '09:00' })
  assert.equal(state.batchRows.has('2026-11-21'), false)
  assert.equal(days[0]!.attendanceTime!.start, '08:46') // 不改写月历中的原始打卡时间。
})

test('hours defaults: single day clamps early punches but retains actual late arrival', async () => {
  const previous = globalThis.orca
  let first = '08:46'
  let approved = false
  let existing = 0
  const date = '2026-11-24'
  let pending = Promise.resolve()
  const app = { team: 'team', status: { identity: 'owner' }, render() {}, invalidate() {},
    invalidateDay() { view.clearDay() },
    run(action: (signal: AbortSignal) => Promise<unknown>, accept: (value: unknown) => void) {
      pending = action(new AbortController().signal).then(accept)
      return pending
    }
  }
  const view = new HoursView(app as unknown as WorkbenchUI)
  const state = view as unknown as { start: string; selected: string; description: string; loadDay(prefill?: boolean): void }
  globalThis.orca = { host: { call: async (_: string, params: { name: string }) => {
    if (params.name === 'tasks.brief') return { output: { ok: true, value: { task: { id: 'task', issueType: { name: '任务' } } } } }
    return { output: { ok: true, value: {
      id: 'day', date, existing,
      worklogs: existing ? [{ task: 'task', description: '原描述', startTime: Date.parse(date + 'T09:00:00+08:00') / 1000 }] : [],
      attendance: { date, fetchedAt: 1,
        ...(approved ? { approved: [{ start: 540, end: 1110, minutes: 480, kind: 'business' }] } : {}),
        punches: [first, '21:20'].map(time => ({ date, realDate: date, time, isNext: false, outFence: false })) }
    } } }
  } } } as unknown as typeof globalThis.orca
  try {
    view.date = date
    for (const [punch, expected] of [['08:46', '09:00'], ['09:00', '09:00'], ['09:10', '09:10']]) {
      first = punch!
      state.loadDay()
      await pending
      assert.equal(state.start, expected)
    }
    // 自动复用原记录时，只沿用任务与描述，不沿用早于首次考勤的开始时间。
    existing = 60
    state.loadDay(true)
    await pending
    assert.equal(state.start, '09:10')
    assert.equal(state.selected, 'task')
    assert.equal(state.description, '原描述')
    // 审批早于首次打卡时，表单仍取实际首次打卡，不能取审批起点。
    approved = true
    first = '10:00'
    state.loadDay(true)
    await pending
    assert.equal(state.start, '10:00')
  } finally { globalThis.orca = previous }
})
