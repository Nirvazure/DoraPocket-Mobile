import { emptyLibrary, librarySchema, type LibraryData, type LibraryItem } from './libraryModel'
import { create } from 'zustand'
import { Linking, Platform, Alert, AppState } from 'react-native'
import { useEffect } from 'react'
import { z } from 'zod'
import {
  fromLegacy,
  pocketSchema,
  syncPocket,
  toggleSaved,
  type Pocket,
  type Tool,
} from '../catalog'
import { read, write } from './platform'
import {
  pendingChanges,
  enqueue,
  reconcile,
  withoutConfirmed,
  type Change,
  type ProfileData,
} from './accountModel'
import {
  libraryCommand,
  login,
  restoreSession,
  syncRemote,
  logout,
  Expired,
  NotPublished,
  Cancelled,
} from './accountApi'

const guestKey = 'pocket-v2.json'
const accountKey = (id: string) => 'account-' + id + '.json'
const accountCache = z.object({
  pocket: pocketSchema,
  library: librarySchema.default(emptyLibrary),
  changes: z.array(
    z.object({
      id: z.string(),
      save: z.boolean(),
      itemId: z.string().optional(),
      updatedAt: z.number().optional(),
    }),
  ),
})
function notify(text: string) {
  if (Platform.OS === 'web') window.alert(text)
  else Alert.alert(text)
}
export function confirmRemoval(item: LibraryItem, accept: () => void) {
  const message = '移除「' + item.name + '」会同时删除云端备注、评分和使用记录，无法恢复。'
  if (Platform.OS === 'web') {
    if (window.confirm(message)) accept()
  } else
    Alert.alert('移出口袋？', message, [
      { text: '取消', style: 'cancel' },
      { text: '移除', style: 'destructive', onPress: accept },
    ])
}
function guest() {
  const raw = read(guestKey)
  return raw !== null
    ? pocketSchema.parse(JSON.parse(raw))
    : fromLegacy(JSON.parse(read('pocket-v1.json') ?? 'null'))
}
function local(id: string | null) {
  try {
    if (!id) return { pocket: guest(), library: emptyLibrary, damaged: false, changes: [] }
    const raw = read(accountKey(id))
    const data = raw
      ? accountCache.parse(JSON.parse(raw))
      : { pocket: fromLegacy(null), library: emptyLibrary, changes: [] }
    return { ...data, damaged: false }
  } catch {
    return { pocket: fromLegacy(null), library: emptyLibrary, damaged: true, changes: [] }
  }
}
function persist(owner: string | null, pocket: Pocket, changes: Change[], library: LibraryData) {
  if (owner) write(accountKey(owner), JSON.stringify({ pocket, changes, library }))
  else write(guestKey, JSON.stringify(pocket))
}

type Store = {
  owner: string | null
  library: LibraryData
  legacy: boolean
  mutating: boolean
  execute: (command: Record<string, unknown>) => Promise<void>
  openItem: (item: LibraryItem) => Promise<boolean>
  profile: ProfileData | null
  busy: boolean
  syncing: boolean
  issue: string
  pocket: Pocket
  changes: Change[]
  damaged: boolean
  guestCount: number
  save: (state: Pocket) => void
  toggle: (tool: Tool) => boolean | void
  open: (tool: Tool) => Promise<boolean>
  sync: (tools: Tool[]) => void
  connect: (restore?: boolean) => Promise<void>
  disconnect: () => Promise<void>
  refresh: (merge?: boolean) => Promise<void>
}
let directory: Tool[] = []
function guestItems() {
  const g = syncPocket(guest(), directory)
  return g.saved
}
function guestCount() {
  try {
    return guestItems().length
  } catch {
    return 0
  }
}
export const usePocket = create<Store>((set, get) => {
  function save(pocket: Pocket, changes = get().changes, library = get().library) {
    if (get().damaged || get().busy) {
      notify('暂时无法保存，请稍后重试')
      return false
    }
    try {
      persist(get().owner, pocket, changes, library)
      set({ pocket, changes, library })
      return true
    } catch {
      notify('未能保存到本机，请检查存储空间后重试。')
      return false
    }
  }
  async function launch(url: string, id: string | null, item?: LibraryItem) {
    const owner = get().owner
    try {
      await Linking.openURL(url)
    } catch {
      notify('未能打开网页，请检查浏览器。')
      return false
    }
    if (owner !== get().owner) return false
    const p = get().pocket
    if (id) save({ ...p, recent: [id, ...p.recent.filter((v) => v !== id)].slice(0, 100) })
    if (owner && item && !get().legacy)
      void libraryCommand({ action: 'open', id: item.id })
        .then(() => {
          if (owner === get().owner) void refresh()
        })
        .catch(() => {
          if (owner === get().owner) set({ issue: '使用记录未同步' })
        })
    return true
  }
  function select(owner: string | null, issue = '') {
    const data = local(owner)
    set({
      ...data,
      legacy: false,
      owner,
      profile: null,
      issue,
      busy: false,
      syncing: false,
      guestCount: owner ? guestCount() : 0,
    })
    get().sync(directory)
  }
  async function connect(restore = false) {
    if (get().busy || get().owner) return
    set({ busy: true, issue: '' })
    try {
      const owner = await (restore ? restoreSession() : login())
      select(owner)
      if (owner) await get().refresh()
    } catch (e) {
      set({
        busy: false,
        issue:
          e instanceof Cancelled
            ? ''
            : e instanceof NotPublished
              ? '移动登录服务尚未上线，请稍后重试'
              : e instanceof Expired
                ? '登录授权已失效，请重试'
                : '登录失败，请检查网络后重试',
      })
    }
  }
  async function disconnect() {
    if (get().busy || get().syncing || get().mutating) return
    set({ busy: true })
    try {
      const revoked = await logout()
      select(null, revoked ? '' : '本机已退出，未能确认远端会话注销')
    } catch {
      set({ busy: false, issue: '无法清除本机登录信息，请重试' })
    }
  }
  async function refresh(merge = false) {
    const { owner, busy, syncing, damaged } = get()
    if (!owner || busy || syncing || damaged || get().mutating) return
    set({ syncing: true, issue: '' })
    try {
      let legacy = false
      let importing = merge ? guestItems() : []
      let unavailable = false,
        conflict = false
      do {
        const batch = get()
          .changes.filter((c) => !legacy || c.save)
          .slice(0, 100)
        // Guest content is copied only after an explicit action and a confirmed server write.
        const importingNow = batch.length ? [] : importing.splice(0, 100).map((t) => t.id)
        const result = await syncRemote(owner, [
          ...batch,
          ...importingNow.map((id) => ({ id, save: true })),
        ])
        if (owner !== get().owner) return
        const { changes, pocket } = get()
        // Identity comparison preserves edits made while this batch was in flight.
        legacy = result.legacy
        const remaining = pendingChanges(changes, batch, legacy)
        const saved = reconcile(result.tools, pocket.saved, remaining)
        conflict ||= batch.some(
          (c) => !c.save && result.library?.items.some((i) => i.toolId === c.id),
        )
        if (!save({ ...pocket, saved }, remaining, result.library)) throw Error('disk')
        set({ profile: result.profile, legacy })
        if (importingNow.length) {
          const before = syncPocket(guest(), directory)
          const left = withoutConfirmed(before.saved, importingNow, result.tools)
          persist(null, { ...before, saved: left }, [], emptyLibrary)
          set({ guestCount: left.length })
        }
        unavailable ||= result.unavailable.length > 0
      } while (importing.length || get().changes.some((c) => !legacy || c.save))
      set({
        issue: conflict
          ? '部分收藏已变化或仍在公开，已保留云端记录'
          : unavailable
            ? '部分道具已下架，未能同步'
            : '',
        syncing: false,
      })
    } catch (e) {
      if (owner !== get().owner) return
      if (e instanceof Expired) {
        await logout(false).catch(() => false)
        select(null, '登录已过期，请重新登录')
      } else
        set({
          syncing: false,
          issue: e instanceof NotPublished ? '同步服务尚未上线' : '同步未完成，已保留本机记录',
        })
    }
  }
  return {
    ...local(null),
    legacy: false,
    mutating: false,
    async execute(command) {
      const { owner, busy, syncing, mutating, damaged } = get()
      if (!owner || busy || syncing || mutating || damaged) throw Error('口袋暂不可写，请稍后重试')
      set({ mutating: true })
      try {
        const result = await libraryCommand(command)
        if (result.warning) notify(result.warning)
      } finally {
        set({ mutating: false })
        if (owner === get().owner) await get().refresh()
      }
    },
    owner: null,
    profile: null,
    busy: false,
    syncing: false,
    issue: '',
    guestCount: 0,
    save,
    connect,
    disconnect,
    refresh,
    toggle(tool) {
      const { owner, pocket, library } = get()
      const removing = pocket.saved.some((t) => t.id === tool.id)
      const item = library.items.find((i) => i.toolId === tool.id)
      if (owner && removing && get().legacy)
        return notify('当前服务仅支持同步和新增公开收藏，请在 Web 端管理移除操作。')
      if (owner && removing && item?.owned && item.published)
        return notify('请先在口袋中取消公开，再移除这件道具')
      if (
        owner &&
        removing &&
        !item &&
        (!get().changes.some((c) => c.id === tool.id && c.save) || get().syncing)
      )
        return notify('请先完成同步，再移除这件道具')
      const apply = () => {
        const now = get()
        if (
          owner !== now.owner ||
          now.mutating ||
          now.pocket.saved.some((t) => t.id === tool.id) !== removing
        )
          return false
        const queue = owner ? enqueue(now.changes, tool.id, !removing) : now.changes
        if (owner && removing && item)
          Object.assign(queue[queue.length - 1], { itemId: item.id, updatedAt: item.updatedAt })
        if (!save({ ...now.pocket, saved: toggleSaved(now.pocket.saved, tool) }, queue))
          return false
        if (owner) void refresh()
        return !removing
      }
      if (owner && removing && item) {
        confirmRemoval(item, apply)
        return false
      }
      return apply()
    },
    async openItem(item) {
      if (!item.available) return false
      return launch(item.url, item.toolId, item)
    },
    async open(tool) {
      return launch(
        tool.url,
        tool.id,
        get().library.items.find((i) => i.toolId === tool.id),
      )
    },
    sync(tools) {
      directory = tools
      const { pocket, damaged, owner, busy } = get()
      if (damaged || busy || !tools.length) return
      const next = syncPocket(pocket, tools)
      if (JSON.stringify(next) !== JSON.stringify(pocket)) save(next)
      if (owner) set({ guestCount: guestCount() })
    },
  }
})
export function useAccountSync(pocketVisible: boolean) {
  const owner = usePocket((st) => st.owner)
  useEffect(() => {
    void usePocket.getState().connect(true)
  }, [])
  useEffect(() => {
    if (!owner) return
    const pull = () => {
      if (AppState.currentState === 'active') void usePocket.getState().refresh()
    }
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') pull()
    })
    if (pocketVisible) pull()
    const timer = pocketVisible ? setInterval(pull, 60000) : undefined
    return () => {
      sub.remove()
      clearInterval(timer)
    }
  }, [owner, pocketVisible])
}
