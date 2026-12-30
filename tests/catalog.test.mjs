import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  parseCatalog,
  initialCatalog,
  nonEmptyCatalog,
  info,
  summary,
  fromLegacy,
  syncPocket,
  toggleSaved,
  search,
  shuffled,
  pocketSchema,
} from '../catalog.ts'
const rows = [
  {
    id: 'a',
    name: 'A',
    url: 'https://a.example',
    status: 'active',
    description: '合并多个 PDF\n\nmerge',
    category: 'productivity',
    platform: 'web',
    requiresAuth: false,
    pricingModel: 'free',
    tags: ['文档'],
  },
  {
    id: 'b',
    name: 'B',
    url: 'https://b.example/',
    status: 'active',
    description: '压缩图片',
    tags: ['png'],
  },
  { id: 'c', name: 'B', url: 'https://c.example', status: 'active' },
]
const list = parseCatalog(rows)
test('只展示有效的公开道具，不保存作者信息或危险链接', () => {
  const data = parseCatalog([
    { ...rows[0], createdByUserId: 'private', iconUrl: 'javascript:x' },
    null,
    { ...rows[1], url: 'file:///abc' },
    { ...rows[2], status: 'inactive' },
  ])
  assert.equal(data.length, 1)
  assert.equal(data[0].iconUrl, null)
  assert.equal('createdByUserId' in data[0], false)
  assert.equal(info(data[0]), '网页 · 免费 · 无需登录')
  assert.equal(summary(data[0]), '合并多个 PDF')
  assert.throws(() => parseCatalog({ items: [] }))
  assert.throws(() => parseCatalog([null]))
  assert.deepEqual(parseCatalog([]), [])
})
test('按分类、标签、组合词和大小写搜索', () => {
  for (const q of ['合并 PDF', 'pdf', '文档', '效率']) assert.equal(search(list, q)[0].id, 'a')
  assert.equal(search(list, '帮我压缩图片')[0].id, 'b')
  assert.equal(search(list, '图片压缩')[0].id, 'b')
  assert.equal(search(list, '无匹配').length, 0)
})
test('任意门不改原始列表，合并重复网址，避免连续两次相同', () => {
  for (let i = 0; i < 100; i++) {
    const next = shuffled([...list, { ...list[0], id: 'duplicate' }], list[0].url, list[0])
    assert.equal(next.length, 3)
    assert.notEqual(next[0].url, list[0].url)
  }
  assert.equal(list[0].id, 'a')
  assert.equal(shuffled([], undefined, list[1])[0].id, 'b')
  assert.deepEqual(shuffled([]), [])
})
test('旧版访客数据只迁移唯一匹配项，保留未匹配名称和输入设置', () => {
  const p = syncPocket(fromLegacy({ saved: ['A', 'B', 'Gone'], recent: ['A'], voice: false }), list)
  assert.deepEqual(p.pending, ['B', 'Gone'])
  assert.equal(p.voice, false)
  assert.deepEqual(p.recent, ['a'])
  assert.equal(p.saved.length, 1)
  assert.deepEqual(syncPocket(p, list), p)
  assert.equal(fromLegacy(null).saved.length, 0)
})
test('同名不同 ID 独立收藏，离线还原，数据更新不丢收藏', () => {
  const saved = toggleSaved(toggleSaved([], list[1]), list[2])
  assert.equal(saved.length, 2)
  const data = pocketSchema.parse(JSON.parse(JSON.stringify({ ...fromLegacy(null), saved })))
  assert.deepEqual(syncPocket(data, []).saved, saved)
  const latest = syncPocket(data, [{ ...list[1], name: 'new' }])
  assert.equal(latest.saved[1].name, 'new')
  assert.deepEqual(toggleSaved(latest.saved, list[1]), [list[2]])
})

test('首次断网、缓存损坏或旧缓存为空时使用内置目录', () => {
  for (const raw of [null, '{', '[]', '[{"status":"inactive"}]']) {
    assert.deepEqual(
      initialCatalog(() => raw, rows),
      list,
    )
  }
  assert.deepEqual(
    initialCatalog(() => {
      throw Error('disk')
    }, rows),
    list,
  )
})
test('优先使用已更新目录，空的全量响应不能覆盖上次成功的数据', () => {
  assert.deepEqual(
    initialCatalog(() => JSON.stringify([rows[1]]), rows),
    [list[1]],
  )
  assert.throws(() => nonEmptyCatalog([]))
  assert.deepEqual(parseCatalog([]), [])
  assert.match(info({ ...list[0], requiresAuth: true }), /需登录该工具/)
})
