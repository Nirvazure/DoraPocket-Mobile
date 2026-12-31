import { test } from 'node:test'
import assert from 'node:assert/strict'
import { snapshotOperations } from '../src/accountModel.ts'
import { librarySchema, filterItems } from '../src/libraryModel.ts'

test('移动同步绑定收藏行和编辑时间，旧缓存没有版本时不发送删除', () => {
  const changes = [
    { id: 'a', save: true },
    { id: 'b', save: false },
    { id: 'c', itemId: 'entry', save: false, updatedAt: 123 },
  ]
  assert.deepEqual(snapshotOperations(changes), {
    version: 2,
    add: ['a'],
    remove: [{ id: 'c', itemId: 'entry', updatedAt: 123 }],
  })
})
const item = {
  id: 'a',
  name: '文档',
  description: '',
  url: 'https://example.org',
  tags: [],
  icon: null,
  category: 'development',
  resourceType: 'documentation',
  owned: true,
  published: false,
  toolId: null,
  available: true,
  folderId: null,
  savedAt: 1,
  updatedAt: 1,
  lastUsedAt: null,
  useCount: 0,
  usageStatus: 'want',
  personalRating: 5,
  personalNote: '私人笔记',
}
test('账号快照保留私人、下架和个人字段，禁止非网页链接', () => {
  const items = [
    item,
    { ...item, id: 'b', toolId: 'tool', available: false, url: '', owned: false },
  ]
  assert.deepEqual(librarySchema.parse({ folders: [], items }).items, items)
  assert.equal(
    librarySchema.safeParse({ folders: [], items: [{ ...item, url: 'file:///x' }] }).success,
    false,
  )
})
test('组合筛选、备注搜索及排序与 Web 一致', () => {
  const rows = [
    item,
    {
      ...item,
      id: 'b',
      folderId: 'f',
      usageStatus: 'using',
      personalNote: '',
      personalRating: 2,
      useCount: 9,
      lastUsedAt: 5,
    },
  ]
  const label = () => '学习文档'
  assert.deepEqual(filterItems(rows, 'none', 'want', '学习文档', '笔记', '最近收藏', label), [item])
  for (const [sort, id] of [
    ['个人评分', 'a'],
    ['最近打开', 'b'],
    ['打开次数', 'b'],
  ])
    assert.equal(filterItems(rows, '', '', '', '', sort, label)[0].id, id)
})
