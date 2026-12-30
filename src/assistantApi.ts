import { Platform } from 'react-native'
import { parseCatalog, type Tool } from '../catalog'
import { readDialogue, type Turn, type Reply } from './dialogue'
import { client } from './queries'
export const base = Platform.OS === 'web' ? '' : 'https://dorapocket.nirvazure.cn'
export function ask(turn: Turn, signal: AbortSignal, update: (r: Reply) => void) {
  return fetch(base + '/api/chat', {
    method: 'POST',
    credentials: 'omit',
    signal,
    headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson' },
    body: JSON.stringify({
      ...turn,
      explanationMode: 'standard',
      recommendationMode: 'market',
      recommendationLimit: 5,
      minMatchScore: 80,
    }),
  }).then((r) => readDialogue(r, signal, update))
}
export async function resolveTools(ids: string[], signal: AbortSignal) {
  const byId = new Map((client.getQueryData<Tool[]>(['catalog']) ?? []).map((t) => [t.id, t]))
  const missing = ids.filter((id) => !byId.has(id))
  if (missing.length) {
    try {
      const r = await fetch(
        base + '/api/market/tools/batch?ids=' + encodeURIComponent(missing.join(',')),
        { credentials: 'omit', signal },
      )
      if (r.ok) for (const tool of parseCatalog(await r.json())) byId.set(tool.id, tool)
    } catch {
      /* Keep the explanation and any known tools if enrichment fails. */
    }
  }
  // Preserve the AI's primary choice. Prefer mobile-friendly alternatives.
  const [primary, ...rest] = ids.flatMap((id) => byId.get(id) ?? [])
  const priority = (t: Tool) => (['mobile', 'mixed', 'web'].includes(t.platform) ? 0 : 1)
  return primary ? [primary, ...rest.sort((a, b) => priority(a) - priority(b))] : []
}
