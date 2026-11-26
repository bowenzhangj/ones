import { test } from 'node:test'
import assert from 'node:assert/strict'
import { defaultWorklogStart, hoursToMinutes, minutesToHoursInput } from '../src/html/hours-input.ts'

test('worklog start: clamp early attendance to 09:00 and retain later minutes', () => {
  for (const [first, expected] of [[undefined, '09:00'], ['08:46', '09:00'], ['09:00', '09:00'],
    ['09:01', '09:01'], ['09:10', '09:10'], ['09:15', '09:15'], ['14:00', '14:00']] as const)
    assert.equal(defaultWorklogStart(first), expected)
})

test('hours input: decimal hours convert exactly without changing calculation or API units', () => {
  for (const [hours, minutes] of [['0.1',6], ['7.7',462], ['10.3',618], ['0.5',30], ['1',60], ['1.5',90], ['.5',30], ['1.10',66], ['0.25',15], ['0.05',3], ['16.5',990]] as const)
    assert.equal(hoursToMinutes(hours), minutes)
  for (const invalid of ['', '0', '-1', 'NaN', 'Infinity', '1e3', '1.001', '0.01', '1,5'])
    assert.throws(() => hoursToMinutes(invalid))
  assert.equal(minutesToHoursInput(30), '0.5')
  assert.equal(minutesToHoursInput(480), '8')
  assert.equal(minutesToHoursInput(990), '16.5')
})
