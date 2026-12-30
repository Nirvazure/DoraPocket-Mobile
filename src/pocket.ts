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
import { enqueue, reconcile, withoutConfirmed, type Change, type ProfileData } from './accountModel'
import {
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
  changes: z.array(z.object({ id: z.string(), save: z.boolean() })),
})
function notify(text: string) {
  if (Platform.OS === 'web') window.alert(text)
  else Alert.alert(text)
}
function guest() {
  const raw = read(guestKey)
  return raw !== null
    ? pocketSchema.parse(JSON.parse(raw))
    : fromLegacy(JSON.parse(read('pocket-v1.json') ?? 'null'))
}
function local(id: string | null) {
  try {
    if (!id) return { pocket: guest(), damaged: false, changes: [] }
    const raw = read(accountKey(id))
    const data = raw
      ? accountCache.parse(JSON.parse(raw))
      : { pocket: fromLegacy(null), changes: [] }
    return { ...data, damaged: false }
  } catch {
    return { pocket: fromLegacy(null), damaged: true, changes: [] }
  }
}
function persist(owner: string | null, pocket: Pocket, changes: Change[]) {
  if (owner) write(accountKey(owner), JSON.stringify({ pocket, changes }))
  else write(guestKey, JSON.stringify(pocket))
}

type Store = {
  owner: string | null
  profile: ProfileData | null
  busy: boolean
  syncing: boolean
  issue: string
  pocket: Pocket
  changes: Change[]
  damaged: boolean
  guestCount: number
  save: (state: Pocket) => void
  toggle: (tool: Tool) => void
  open: (tool: Tool) => Promise<void>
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
  function save(pocket: Pocket, changes = get().changes) {
    if (get().damaged || get().busy) {
      notify('暂时无法保存，请稍后重试')
      return false
    }
    try {
      persist(get().owner, pocket, changes)
      set({ pocket, changes })
      return true
    } catch {
      notify('未能保存到本机，请检查存储空间后重试。')
      return false
    }
  }
  function select(owner: string | null, issue = '') {
    const data = local(owner)
    set({
      ...data,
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
    if (get().busy || get().syncing) return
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
    if (!owner || busy || syncing || damaged) return
    set({ syncing: true, issue: '' })
    try {
      let importing = merge ? guestItems() : []
      let unavailable = false
      do {
        const batch = get().changes.slice(0, 100)
        // Guest content is copied only after an explicit action and a confirmed server write.
        const importingNow = batch.length ? [] : importing.splice(0, 100).map((t) => t.id)
        const result = await syncRemote(owner, [
          ...batch,
          ...importingNow.map((id) => ({ id, save: true })),
        ])
        if (owner !== get().owner) return
        const { changes, pocket } = get()
        // Identity comparison preserves edits made while this batch was in flight.
        const remaining = changes.filter((change) => !batch.includes(change))
        const saved = reconcile(result.tools, pocket.saved, remaining)
        if (!save({ ...pocket, saved }, remaining)) throw Error('disk')
        set({ profile: result.profile })
        if (importingNow.length) {
          const before = syncPocket(guest(), directory)
          const left = withoutConfirmed(before.saved, importingNow, result.tools)
          persist(null, { ...before, saved: left }, [])
          set({ guestCount: left.length })
        }
        unavailable ||= result.unavailable.length > 0
      } while (importing.length || get().changes.length)
      set({ issue: unavailable ? '部分道具已下架，未能同步' : '', syncing: false })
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
      const { owner, pocket, changes } = get()
      const saved = toggleSaved(pocket.saved, tool)
      const queue = owner
        ? enqueue(
            changes,
            tool.id,
            saved.some((t) => t.id === tool.id),
          )
        : changes
      if (save({ ...pocket, saved }, queue) && owner) void refresh()
    },
    async open(tool) {
      const owner = get().owner
      try {
        await Linking.openURL(tool.url)
      } catch {
        notify('未能打开网页，请检查浏览器。')
        return
      }
      if (owner !== get().owner) return
      const p = get().pocket
      save({ ...p, recent: [tool.id, ...p.recent.filter((id) => id !== tool.id)].slice(0, 100) })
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
