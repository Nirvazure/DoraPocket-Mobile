import { z } from 'zod'

const categories: Record<string, string> = {
  ai_assistant: 'AI 助手',
  search: '搜索',
  developer: '开发',
  design: '设计',
  productivity: '效率',
  media: '媒体',
  learning: '学习',
  writing: '写作',
  other: '其他',
}
const platforms: Record<string, string> = {
  web: '网页',
  desktop: '桌面端',
  mobile: '移动端',
  api: 'API',
  mixed: '多平台',
}
const prices: Record<string, string> = {
  free: '免费',
  freemium: '免费增值',
  paid: '付费',
  subscription: '订阅',
}
const label = (values: Record<string, string>, key: string, fallback: string) =>
  Object.hasOwn(values, key) ? values[key] : fallback
const webUrl = z
  .string()
  .trim()
  .regex(/^https?:\/\//i)
  .refine((value) => {
    try {
      const u = new URL(value)
      return !!u.hostname && !u.username && !u.password
    } catch {
      return false
    }
  })
export const toolSchema = z.object({
  id: z.string().trim().min(1),
  name: z.string().trim().min(1),
  url: webUrl,
  status: z.literal('active'),
  description: z.string().trim().catch(''),
  tags: z.array(z.string()).catch([]),
  iconUrl: webUrl
    .refine((u) => u.startsWith('https://'))
    .nullable()
    .catch(null),
  category: z.string().catch('other'),
  pricingModel: z.string().catch('unknown'),
  platform: z.string().catch('unknown'),
  requiresAuth: z.boolean().nullable().catch(null),
})
export type Tool = z.infer<typeof toolSchema>
export type Viewer = { title: string; list: Tool[]; index: number }
export function category(t: Tool) {
  return label(categories, t.category, '其他')
}
export function info(t: Tool) {
  return [
    label(platforms, t.platform, '平台未标注'),
    label(prices, t.pricingModel, '价格未标注'),
    t.requiresAuth === null ? null : t.requiresAuth ? '需登录该工具' : '无需登录',
  ]
    .filter(Boolean)
    .join(' · ')
}
export function summary(t: Tool) {
  return t.description.split('\n')[0] || t.tags.join(' · ') || new URL(t.url).hostname
}
export function parseCatalog(input: unknown): Tool[] {
  const rows = z.array(z.unknown()).parse(input)
  const unique = new Map<string, Tool>()
  for (const row of rows) {
    const parsed = toolSchema.safeParse(row)
    if (parsed.success) unique.set(parsed.data.id, parsed.data)
  }
  if (rows.length && !unique.size) throw new Error('道具数据格式异常')
  return [...unique.values()]
}

// An empty search is valid. An empty full sync must not erase the last usable catalog.
export function nonEmptyCatalog(input: unknown) {
  const data = parseCatalog(input)
  if (!data.length) throw new Error('目录暂时为空')
  return data
}

export function initialCatalog(read: () => string | null, bundled: unknown) {
  try {
    const cached = read()
    if (cached) return nonEmptyCatalog(JSON.parse(cached))
  } catch {
    // A broken cache can be replaced on the next successful refresh.
  }
  return nonEmptyCatalog(bundled)
}

export function search(list: Tool[], query: string) {
  const text = query
    .toLowerCase()
    .trim()
    .replace(/^(请|帮我|我想|找一个|找个|一下)+/gu, '')
  if (!text) return list
  const words = text.split(/[\s,，。]+/).filter(Boolean)
  const parts = words.flatMap((w) => w.match(/[a-z0-9.+#-]+|[\u4e00-\u9fff]+/gi) ?? [w])
  const terms = parts.flatMap((w) =>
    /^[\u4e00-\u9fff]{4,}$/.test(w)
      ? Array.from({ length: w.length - 1 }, (_, i) => w.slice(i, i + 2))
      : [w],
  )
  return list
    .map((t) => {
      const name = t.name.toLowerCase()
      const corpus = [name, category(t), t.description, ...t.tags].join(' ').toLowerCase()
      const score =
        name === text
          ? 1000
          : name.includes(text)
            ? 500
            : corpus.includes(text)
              ? 200
              : terms.reduce((n, w) => n + (corpus.includes(w) ? w.length : 0), 0)
      return { t, score }
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.t)
}

export function shuffled(list: Tool[], previous?: string, first?: Tool) {
  const copy = list.slice()
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  if (first) copy.unshift(first)
  const seen = new Set<string>()
  const unique = copy.filter((t) => {
    const key = t.url.replace(/\/$/, '')
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  if (unique.length > 1 && unique[0].url === previous) unique.push(unique.shift()!)
  return unique
}

export const pocketSchema = z.object({
  version: z.literal(2),
  cloud: z.boolean().default(false),
  autoSpeak: z.boolean().default(true),
  voice: z.boolean(),
  saved: z.array(toolSchema),
  recent: z.array(z.string()),
  pending: z.array(z.string()),
  priorRecent: z.array(z.string()),
})
export type Pocket = z.infer<typeof pocketSchema>
export function fromLegacy(value: unknown): Pocket {
  const old = z
    .object({ saved: z.array(z.string()), recent: z.array(z.string()), voice: z.boolean() })
    .safeParse(value)
  return {
    version: 2,
    cloud: false,
    autoSpeak: true,
    saved: [],
    recent: [],
    voice: old.success ? old.data.voice : true,
    pending: old.success ? old.data.saved : [],
    priorRecent: old.success ? old.data.recent : [],
  }
}
export function syncPocket(state: Pocket, tools: Tool[]): Pocket {
  const byId = new Map(tools.map((t) => [t.id, t]))
  const saved = state.saved.map((t) => byId.get(t.id) ?? t)
  const names = new Map<string, Tool | null>()
  for (const t of tools) {
    const key = t.name.toLowerCase()
    names.set(key, names.has(key) ? null : t)
  }
  // The original prototype used the shorter product name.
  const lookup = (name: string) =>
    names.get(name.toLowerCase()) ??
    (name === 'PDF24' && !names.has('pdf24') ? names.get('pdf24 tools') : null)
  const pending = state.pending.filter((n) => {
    const t = lookup(n)
    if (!t) return true
    if (!saved.some((s) => s.id === t.id)) saved.push(t)
    return false
  })
  const recent = new Set(state.recent)
  const priorRecent = state.priorRecent.filter((n) => {
    const t = lookup(n)
    if (!t) return true
    recent.add(t.id)
    return false
  })
  return { ...state, saved, recent: [...recent], pending, priorRecent }
}
export function toggleSaved(saved: Tool[], tool: Tool) {
  return saved.some((t) => t.id === tool.id)
    ? saved.filter((t) => t.id !== tool.id)
    : [tool, ...saved]
}
