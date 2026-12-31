import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  exchangeSnapshot,
  UnsupportedSnapshot,
  pendingChanges,
  callbackCode,
  preview,
  redirect,
  enqueue,
  operations,
  reconcile,
  withoutConfirmed,
} from '../src/accountModel.ts'

const state = 'f'.repeat(32)
const pending = { state, verifier: 'x'.repeat(64), created: 10000 }
test('登录只接受本次短时授权和固定回跳', () => {
  const query = 'state=' + state + '&code=test'
  const app = redirect + '?' + query
  assert.equal(callbackCode(app, pending, false, 10001), 'test')
  assert.equal(callbackCode(preview + '#' + query, pending, true, 10001), 'test')
  for (const value of [
    app.replace('auth/', 'evil/'),
    app + '&code=another',
    app + '&error=denied',
    app.replace(state, 'other'),
    preview + '#' + query,
  ]) {
    assert.equal(callbackCode(value, pending, false, 10001), null)
  }
  assert.equal(callbackCode(app, pending, false, 610001), null)
})
const a = { id: 'aa' },
  b = { id: 'bb' },
  c = { id: 'cc' }
test('重复收藏、取消和离线重试合并成最终意图', () => {
  let q = enqueue([], a.id, true)
  q = enqueue(q, a.id, false)
  q = enqueue(q, b.id, true)
  assert.deepEqual(operations(q), { add: [b.id], remove: [a.id] })
  assert.deepEqual(reconcile([a, c], [b], q), [c, b])
  assert.deepEqual(reconcile([c, b], [b], q), [c, b])
  assert.deepEqual(reconcile([c], [b], []), [c])
})
test('只移除本次确认已同步的游客道具，下架、未请求记录留在访客口袋', () => {
  assert.deepEqual(withoutConfirmed([a, b, c], [a.id, c.id], [a, b]), [b, c])
  assert.deepEqual(withoutConfirmed([a, b], [a.id, b.id], []), [a, b])
})
test('网络返回期间反向操作不会被之前的确认覆盖', () => {
  const batch = enqueue([], a.id, true)
  const live = enqueue(batch, a.id, false)
  const pending = live.filter((row) => !batch.includes(row))
  assert.deepEqual(reconcile([a, b], [b], pending), [b])
})

test('旧服务拒绝新版格式时只兼容新增，保留删除队列，新版上线后恢复版本保护', async () => {
  const changes = [
    { id: 'new', save: true },
    { id: 'old', save: false, itemId: 'i', updatedAt: 1 },
  ]
  const calls = []
  const result = await exchangeSnapshot(changes, async (body) => {
    calls.push(body)
    if (body.version === 2) throw new UnsupportedSnapshot()
    return { tools: [] }
  })
  assert.equal(result.legacy, true)
  assert.deepEqual(calls[1], { add: ['new'], remove: [] })
  const pending = pendingChanges(changes, changes, true)
  assert.deepEqual(pending, [changes[1]])
  const next = await exchangeSnapshot(pending, async (body) => body)
  assert.equal(next.legacy, false)
  assert.deepEqual(next.data.remove, [{ id: 'old', itemId: 'i', updatedAt: 1 }])
  assert.deepEqual(pendingChanges(pending, pending, false), [])
})
test('认证失败或网络故障不触发旧协议重试', async () => {
  let count = 0
  await assert.rejects(
    exchangeSnapshot([], async () => {
      count++
      throw Error('offline')
    }),
    /offline/,
  )
  assert.equal(count, 1)
})
