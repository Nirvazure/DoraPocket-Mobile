import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  parseCatalog,
  category,
  standardTools,
  canSearchRemote,
  mergeSearch,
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

test('分类与图标兼容 Web，创意灵感只有专用条目排除在推荐外', () => {
  const data = parseCatalog([
    {
      ...rows[0],
      resourceType: 'library',
      url: 'https://github.com/org/repo',
      iconUrl: '/site-icons/nextjs.org.png',
    },
    {
      ...rows[1],
      resourceType: 'inspiration',
      placement: 'standard',
      iconUrl: '//fake.test/xx.png',
    },
    { ...rows[2], resourceType: 'mcp', placement: 'inspiration_only' },
    { ...rows[1], id: 'd', resourceType: 'mcp', iconUrl: '/site-icons/../login' },
  ])
  assert.deepEqual(data.map(category), ['开源项目', '创意灵感', '创意灵感', 'AI 能力'])
  assert.equal(data[0].iconUrl, 'https://dorapocket.nirvazure.cn/site-icons/nextjs.org.png')
  assert.equal(data[1].iconUrl, null)
  assert.equal(data[3].iconUrl, null)
  assert.deepEqual(
    standardTools(data).map((t) => t.id),
    ['a', 'b', 'd'],
  )
  assert.equal(shuffled([data[2]], undefined, data[2]).length, 0)
})
test('抽屉保留远端排名，单汉字可在线搜索，精确分类优先于标签', () => {
  const data = parseCatalog([
    { ...rows[0], resourceType: 'documentation', tags: ['开源项目'] },
    { ...rows[1], resourceType: 'github' },
  ])
  assert.equal(canSearchRemote('图'), true)
  assert.equal(canSearchRemote('a'), false)
  assert.deepEqual(mergeSearch(data, '开源项目', data), [data[1]])
  assert.deepEqual(mergeSearch(data, 'PDF', [data[1]]), [data[1], data[0]])
})
test('旧缓存离线沿用最新内置分类，并保留只存在于旧缓存的条目', () => {
  const data = initialCatalog(
    () => JSON.stringify(rows),
    [{ ...rows[0], resourceType: 'software', placement: 'standard' }],
  )
  assert.equal(category(data[0]), '软件应用')
  assert.equal(data.length, 3)
})

test('旧目录升级时补上仅灵感条目，完整新版缓存保持优先', () => {
  const updated = [
    { ...rows[0], resourceType: 'software', placement: 'standard' },
    { ...rows[1], resourceType: 'inspiration', placement: 'inspiration_only' },
  ]
  assert.deepEqual(
    initialCatalog(() => JSON.stringify([rows[0]]), updated),
    parseCatalog(updated),
  )
  const recent = [updated[0]]
  assert.deepEqual(
    initialCatalog(() => JSON.stringify(recent), updated),
    parseCatalog(recent),
  )
})
