import { z } from 'zod'
const version = z.int().nonnegative()
const icon = z.string().nullable()
const resource = z.object({
  name: z.string(),
  description: z.string(),
  url: z.string(),
  tags: z.array(z.string()),
  category: z.string(),
  resourceType: z.string(),
  icon,
  iconUrl: icon.optional(),
})
export const libraryItem = resource
  .extend({
    id: z.string(),
    toolId: z.string().nullable(),
    owned: z.boolean(),
    published: z.boolean(),
    publicInfo: resource
      .extend({ version, inspirationOnly: z.boolean().optional(), iconUrl: icon })
      .optional(),
    customIcon: icon.optional(),
    originalLogo: icon.optional(),
    available: z.boolean(),
    savedAt: version,
    updatedAt: version,
    lastUsedAt: version.nullable(),
    useCount: version,
    folderId: z.string().nullable(),
    usageStatus: z.enum(['want', 'using']),
    personalRating: z.number().nullable(),
    personalNote: z.string(),
  })
  .refine((item) => !item.available || /^https?:\/\//i.test(item.url))
export const librarySchema = z.object({
  folders: z.array(z.object({ id: z.string(), name: z.string() })),
  items: z.array(libraryItem),
})
export type LibraryItem = z.infer<typeof libraryItem>
export type LibraryData = z.infer<typeof librarySchema>
export const emptyLibrary: LibraryData = { folders: [], items: [] }
export const sortNames = ['最近收藏', '最近打开', '打开次数', '个人评分', '名称顺序'] as const
export function filterItems(
  items: LibraryItem[],
  folder: string,
  status: string,
  type: string,
  query: string,
  sort: string,
  label: (item: LibraryItem) => string,
) {
  const q = query.trim().toLowerCase()
  return items
    .filter(
      (item) =>
        (!folder || folder === (item.folderId ?? 'none')) &&
        (!status || item.usageStatus === status) &&
        (!type || type === label(item)) &&
        (!q ||
          [
            item.name,
            item.description,
            item.personalNote,
            item.url,
            label(item),
            ...item.tags,
          ].some((v) => v.toLowerCase().includes(q))),
    )
    .sort((a, b) => {
      const newest = b.savedAt - a.savedAt
      switch (sort) {
        case '最近打开':
          return (b.lastUsedAt ?? 0) - (a.lastUsedAt ?? 0) || newest
        case '打开次数':
          return b.useCount - a.useCount || newest
        case '个人评分':
          return (b.personalRating ?? 0) - (a.personalRating ?? 0) || newest
        case '名称顺序':
          return a.name.localeCompare(b.name, 'zh-CN', { numeric: true }) || newest
        default:
          return newest
      }
    })
}
