import { Platform } from 'react-native'
import { parseCatalog, type Tool } from '../catalog'
import { readDialogue, orderTools, type Turn, type Reply } from './dialogue'
import { fetch as expoFetch } from 'expo/fetch'
import { mobileRequest } from './accountApi'
import { turnPreferences } from './RecommendationSettings'
import { client } from './queries'
export const base = Platform.OS === 'web' ? '' : 'https://dorapocket.nirvazure.cn'
export async function ask(
  turn: Turn,
  owner: string | null,
  preferences: ReturnType<typeof turnPreferences>,
  signal: AbortSignal,
  update: (r: Reply) => void,
) {
  const options: RequestInit = {
    method: 'POST',
    credentials: 'omit',
    signal,
    headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson' },
    body: JSON.stringify({
      ...turn,
      ...preferences,
    }),
  }
  const response = await (owner
    ? mobileRequest('/api/chat', options)
    : Platform.OS === 'web'
      ? fetch(base + '/api/chat', options)
      : expoFetch(base + '/api/chat', options))
  return readDialogue(response, signal, update)
}
export async function resolveTools(
  ids: string[],
  signal: AbortSignal,
  preview: (tools: Tool[]) => void,
) {
  const byId = new Map((client.getQueryData<Tool[]>(['catalog']) ?? []).map((t) => [t.id, t]))
  const missing = ids.filter((id) => !byId.has(id))
  if (missing.length) {
    if (byId.has(ids[0])) preview(orderTools(ids, byId))
    const timeout = new AbortController()
    const cancel = () => timeout.abort()
    signal.addEventListener('abort', cancel)
    const timer = setTimeout(cancel, 12000)
    try {
      const r = await fetch(
        base + '/api/market/tools/batch?ids=' + encodeURIComponent(missing.join(',')),
        { credentials: 'omit', signal: timeout.signal },
      )
      if (r.ok) for (const tool of parseCatalog(await r.json())) byId.set(tool.id, tool)
    } catch {
      /* Keep the explanation and any known tools if enrichment fails. */
    } finally {
      clearTimeout(timer)
      signal.removeEventListener('abort', cancel)
    }
  }
  return orderTools(ids, byId)
}

export async function postRecommendation(path: 'evaluation' | 'session-action', data: object) {
  const response = await mobileRequest('/api/me/recommendations/' + path, {
    method: 'POST',
    body: JSON.stringify(data),
  })
  if (!response.ok) throw Error('提交失败')
}
