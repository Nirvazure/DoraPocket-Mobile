import { test } from 'node:test'
import assert from 'node:assert/strict'
import { keyboardOverlap, taskLayout } from '../src/keyboardLayout.ts'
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

test('相同宽度下待命、输入、创建任务和流式回复使用同一模型尺寸', () => {
  for (const width of [320, 360, 390, 430, 768]) {
    const idle = taskLayout(width, 620, false)
    const typing = taskLayout(width, 320, false)
    const pending = taskLayout(width, 560, true)
    const complete = taskLayout(width, 620, true)
    assert.equal(idle.figureLimit, typing.figureLimit)
    assert.equal(pending.figureLimit, idle.figureLimit)
    assert.equal(complete.stageHeight, pending.stageHeight)
    assert.equal(complete.stageHeight, idle.figureLimit + 32)
  }
})
test('可用空间不足时优先为正文留出空间，不拉伸画布', () => {
  for (const height of [350, 410, 520, 680, 940]) {
    const layout = taskLayout(360, height, true)
    assert.ok(height - layout.stageHeight >= 230)
  }
  assert.equal(taskLayout(320, 340, true).stageHeight, 0)
  assert.equal(taskLayout(390, 320, false).stageHeight, 320)
})
