import { test } from 'node:test'
import assert from 'node:assert/strict'
import { keyboardOverlap } from '../src/keyboardLayout.ts'
test('全屏窗口只避让键盘覆盖区域，候选栏变高时跟随', () => {
  assert.equal(keyboardOverlap(880, 524), 356)
  assert.equal(keyboardOverlap(880, 479), 401)
})
test('系统已缩小窗口时不会重复抬升，收起后无空隙', () => {
  assert.equal(keyboardOverlap(524, 524), 0)
  assert.equal(keyboardOverlap(550, 524), 26)
  assert.equal(keyboardOverlap(880, undefined), 0)
  assert.equal(keyboardOverlap(0, 524), 0)
})
