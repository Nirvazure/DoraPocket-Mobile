import test from 'node:test'
import assert from 'node:assert/strict'
import {
  initialDraft,
  buildCommand,
  previewUrl,
  guessResourceType,
  fillPreview,
} from '../src/libraryDraft.ts'

const item = {
  id: 'pocket-id',
  toolId: 'public-id',
  owned: true,
  published: true,
  updatedAt: 9,
  name: '个人别名',
  description: '收藏描述',
  personalNote: '私密备注',
  personalRating: 4,
  folderId: 'folder',
  usageStatus: 'using',
  customIcon: 'bot',
  tags: ['AI'],
  url: 'https://example.com',
  category: 'ai',
  resourceType: 'website',
  publicInfo: {
    version: 11,
    name: '公开名称',
    description: '公开描述',
    tags: ['AI'],
    category: 'ai',
    resourceType: 'website',
    url: 'https://example.com',
  },
}

test('内部网址和签名链接强制私藏，识别时移除查询串和片段', () => {
  for (const url of [
    'http://192.168.1.1/',
    'http://portal.lan',
    'https://example.com/#access_token=ab',
    'https://example.com/redirect?to=%3Fsecret%3Dxyz',
  ]) {
    assert.equal(previewUrl(url), '')
    const form = { ...initialDraft(null), url, name: '站点', privateOnly: false }
    assert.equal(buildCommand(null, form, 'personal').privateOnly, true)
  }
  assert.equal(previewUrl('https://example.com/a?q=b#c'), 'https://example.com/a')
  assert.equal(previewUrl('https://user:pass@example.com/'), '')
  assert.throws(() =>
    buildCommand(null, { ...initialDraft(null), name: '测试', url: 'file:///private' }, 'personal'),
  )
})

test('识别结果不覆盖手填字段，网址变化不会带入旧图标', () => {
  const draft = { ...initialDraft(null), name: '手填', url: 'https://example.com', icon: 'bot' }
  const manual = new Set(['name', 'icon'])
  const next = fillPreview(draft, manual, {
    title: '官方文档',
    description: '新描述',
    icons: ['logo'],
  })
  assert.equal(next.name, '手填')
  assert.equal(next.description, '新描述')
  assert.equal(next.resourceType, 'documentation')
  assert.equal(next.icon, 'bot')
  assert.equal(next.iconDataUrl, undefined)
  assert.equal(fillPreview({ ...draft, iconDataUrl: 'old' }, new Set()).iconDataUrl, undefined)
  assert.equal(guessResourceType('https://github.com/a/b'), 'github')
})

test('公众工具的个人编辑不会固化未改动的公开字段', () => {
  const form = initialDraft(item)
  const result = buildCommand(item, { ...form, personalRating: 5 }, 'personal')
  assert.deepEqual(result, {
    action: 'update',
    updatedAt: 9,
    id: 'pocket-id',
    patch: {
      personalRating: 5,
      folderId: 'folder',
      usageStatus: 'using',
      personalNote: '私密备注',
    },
  })
})

test('公开资料只取公开字段，两种版本都带上，非本人不能修改', () => {
  const form = initialDraft(item, true)
  assert.deepEqual(buildCommand(item, form, 'editPublic'), {
    action: 'editPublic',
    id: 'pocket-id',
    updatedAt: 9,
    toolVersion: 11,
    name: '公开名称',
    description: '公开描述',
    category: 'ai',
    tags: ['AI'],
    resourceType: 'website',
    url: item.url,
  })
  assert.deepEqual(buildCommand(item, form, 'unpublish'), {
    action: 'unpublish',
    id: 'pocket-id',
    updatedAt: 9,
    toolVersion: 11,
  })
  assert.throws(() => buildCommand({ ...item, owned: false }, form, 'editPublic'))
})

test('首次公开不携带备注、评分及文件夹，敏感链接禁止公开', () => {
  const privateItem = { ...item, toolId: null, published: false, publicInfo: undefined }
  const result = buildCommand(privateItem, initialDraft(privateItem, true), 'publish')
  assert.equal(result.name, privateItem.name)
  assert.equal(result.personalNote, undefined)
  assert.equal(result.personalRating, undefined)
  assert.equal(result.folderId, undefined)
  assert.throws(() =>
    buildCommand({ ...privateItem, url: 'http://dev.lan' }, initialDraft(privateItem), 'publish'),
  )
})
