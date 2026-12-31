import type { LibraryItem } from './libraryModel'

export type EditorMode = 'personal' | 'publish' | 'editPublic' | 'unpublish'
export type Metadata = { title: string; description: string; icons: string[] }

function parseUrl(raw: string) {
  const value = raw.trim()
  if (!/^https?:\/\/[^/\\\s]/i.test(value) || /[\s\\\0]/.test(value)) return null
  try {
    const url = new URL(value)
    return url.hostname && url.href.length <= 4096 ? url : null
  } catch {
    return null
  }
}

// Mirror Web site-metadata and collection rules on devices without URL.parse.
// Only the website is shared. Never auto-publish local addresses or signed links.
export function requiresPrivateSave(value: string): boolean {
  const url = parseUrl(value)
  if (!url) return false
  const host = url.hostname.replace(/\.$/, '')
  if (
    url.username ||
    url.password ||
    url.port ||
    !host.includes('.') ||
    host.includes(':') ||
    /(?:^|\.)(?:localhost|local|internal|lan|home|arpa|corp|intranet|private|onion|test|invalid)$/.test(
      host,
    ) ||
    /^\d+(?:\.\d+){3}$/.test(host)
  )
    return true
  // Include SPA fragments and encoded redirect parameters.
  let path = url.pathname + url.search + url.hash
  try {
    for (let depth = 0; depth < 2 && path.includes('%'); depth++) path = decodeURIComponent(path)
  } catch {
    return true
  }
  const sensitiveKey =
    /(?:token|password|signature|secret|credential|session|apikey|accesskey|authkey|invitecode|authorizationcode|authcode|resetcode|passcode|magiclink)|^(?:key|code|auth|authorization|sig|pwd|pass|otp|ticket|jwt|invite|sid)$/
  return [...path.matchAll(/[?&#;/]([^?&#;=/]+)(?==|\/)/g)].some(([, key]) =>
    sensitiveKey.test(key.toLowerCase().replace(/[-_.+\s]/g, '')),
  )
}

export function previewUrl(raw: string) {
  const url = parseUrl(raw)
  if (!url || requiresPrivateSave(raw)) return ''
  url.search = ''
  url.hash = ''
  return url.href
}

export function guessResourceType(raw: string, title = ''): string {
  const url = parseUrl(raw)
  if (!url) return 'website'
  const host = url.hostname.replace(/^www\./, '')
  const path = url.pathname
  if (
    host === 'github.com' &&
    /^\/[a-z0-9-]+\/[a-z0-9_.-]+/i.test(path) &&
    !/^\/(orgs|users|settings|marketplace|features|topics|collections|sponsors|login|search|notifications|enterprise|apps|site|about|issues|pulls)\//i.test(
      path,
    )
  ) {
    return /\/skills\/[^/]+|\/skill\.md$/i.test(path) ? 'skill' : 'github'
  }
  if (
    /^(skillsmp\.com|smithery\.ai|glama\.ai|mcpservers\.org)$/.test(host) ||
    /\/skills?\/|\/mcp\//i.test(path) ||
    /\b(?:MCP Server|Agent Skills?)\b/i.test(title)
  )
    return 'skill'
  if (
    /^(apps\.apple\.com|play\.google\.com|chromewebstore\.google\.com|addons\.mozilla\.org)$/.test(
      host,
    ) ||
    /\/downloads?(?:\/|$)|\.(?:exe|dmg|apk|msi|deb|appimage)$/i.test(path)
  )
    return 'software'
  if (
    /^(docs?|developer|wiki|learn)\./.test(host) ||
    /\/(docs?|guide|tutorials?|manual|wiki)(?:\/|$)/i.test(path) ||
    /官方文档|使用教程|开发指南|documentation/i.test(title)
  )
    return 'documentation'
  if (
    /^(news|blog|press|rss)\./.test(host) ||
    /^(hellogithub\.com|anyway\.fm|36kr\.com|sspai\.com|newsnow\.busiyi\.world)$/.test(host) ||
    /\/(blog|news|articles?)(?:\/|$)/.test(path) ||
    /新闻|资讯|博客|播客/.test(title)
  )
    return 'news'
  if (
    /^(awwwards\.com|dribbble\.com|behance\.net|zcool\.com\.cn)$/.test(host) ||
    /作品集|创意灵感/.test(title)
  )
    return 'inspiration'
  if (
    /^(flaticon\.com|unsplash\.com|iconfont\.cn|lucide\.dev|uiverse\.io|huggingface\.co)$/.test(
      host,
    ) ||
    /素材库|模板库|图标库/.test(title)
  )
    return 'marketplace'
  if (
    /官方网站|官网|official (?:site|website)/i.test(title) ||
    (path === '/' &&
      /^(apple\.com|openai\.com|microsoft\.com|vuejs\.org|minimaxi\.com)$/.test(host))
  )
    return 'official'
  return 'website'
}

export function initialDraft(item: LibraryItem | null, publicMode = false) {
  const source = publicMode ? (item?.publicInfo ?? item) : item
  return {
    name: source?.name ?? '',
    description: source?.description ?? '',
    url: source?.url ?? '',
    resourceType: source?.resourceType ?? 'website',
    tags: source?.tags.join('，') ?? '',
    icon: item?.customIcon ?? '',
    iconDataUrl: undefined as string | undefined,
    folderId: item?.folderId ?? null,
    usageStatus: item?.usageStatus ?? 'want',
    personalRating: item?.personalRating ?? null,
    personalNote: item?.personalNote ?? '',
    privateOnly: false,
  }
}
export type Draft = ReturnType<typeof initialDraft>

export function fillPreview(
  draft: Draft,
  manual: ReadonlySet<keyof Draft>,
  data?: Metadata,
): Draft {
  const host = parseUrl(draft.url)?.hostname ?? ''
  const name = manual.has('name') ? draft.name : (data?.title || host).slice(0, 120)
  return {
    ...draft,
    name,
    description: manual.has('description') ? draft.description : (data?.description ?? ''),
    resourceType: manual.has('resourceType')
      ? draft.resourceType
      : guessResourceType(draft.url, data?.title || name),
    iconDataUrl: manual.has('icon') ? draft.iconDataUrl : data?.icons[0],
  }
}

function tags(raw: string) {
  const unique = new Map<string, string>()
  for (const value of raw.split(/[,，]/)) {
    const tag = value.trim().replace(/\s+/g, ' ')
    if (tag.length > 60) throw Error('每个标签最多 60 字')
    if (tag && !unique.has(tag.toLowerCase())) unique.set(tag.toLowerCase(), tag)
  }
  if (unique.size > 8) throw Error('最多填写 8 个标签')
  return [...unique.values()]
}

export function buildCommand(
  item: LibraryItem | null,
  draft: Draft,
  mode: EditorMode,
): Record<string, unknown> {
  const version = item && { id: item.id, updatedAt: item.updatedAt }
  const info = item?.publicInfo
  if (mode !== 'personal') {
    if (
      !item?.owned ||
      (mode === 'publish' ? item.published : !item.published) ||
      (item.toolId && !info)
    )
      throw Error('公开状态已变化，请刷新口袋')
    if (mode === 'unpublish') return { action: mode, ...version, toolVersion: info?.version }
  }
  const name = draft.name.trim()
  const description = draft.description.trim()
  if (!name || name.length > 120) throw Error('请填写 1 至 120 字的名称')
  const url = (mode === 'personal' ? draft.url : (info?.url ?? item?.url ?? '')).trim()
  if (mode !== 'personal' || !item?.toolId) {
    const parsed = parseUrl(url)
    if (!parsed || parsed.username || parsed.password)
      throw Error('请填写不含登录凭据的完整 http 或 https 网址')
  }
  if (mode !== 'personal' && item) {
    if (mode === 'publish' && requiresPrivateSave(url))
      throw Error('链接可能包含敏感信息，仅自己可见')
    return {
      action: mode,
      ...version,
      toolVersion: info?.version,
      name,
      description,
      url,
      category: info?.category ?? item.category,
      tags: tags(draft.tags),
      resourceType: info?.inspirationOnly ? 'inspiration' : draft.resourceType,
      ...(mode === 'publish' && {
        includeLogo: !!item.originalLogo && !item.toolId && !item.customIcon,
      }),
    }
  }
  const icon = draft.icon || null
  const personal = {
    folderId: draft.folderId,
    personalNote: draft.personalNote.trim(),
    personalRating: draft.personalRating,
    usageStatus: draft.usageStatus,
  }
  if (item?.toolId) {
    const patch = {
      ...personal,
      ...(item.name !== name && { name }),
      ...(item.description !== description && { description }),
      ...((item.customIcon ?? null) !== icon && { icon }),
    }
    return { action: 'update', ...version, patch }
  }
  const fields = {
    ...personal,
    name,
    description,
    url,
    icon,
    category: item?.category ?? 'other',
    resourceType: draft.resourceType,
    tags: tags(draft.tags),
  }
  if (item) return { action: 'update', ...version, patch: fields }
  return {
    action: 'create',
    ...fields,
    privateOnly: draft.privateOnly || requiresPrivateSave(url),
    iconDataUrl: draft.iconDataUrl,
  }
}
