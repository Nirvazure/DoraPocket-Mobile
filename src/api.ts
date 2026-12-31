import { Platform } from 'react-native'
import { nonEmptyCatalog, parseCatalog, toolSchema } from '../catalog'
import { z } from 'zod'

const path = '/api/market/tools'
const base = Platform.OS === 'web' ? path : 'https://dorapocket.nirvazure.cn' + path

async function request(suffix: string, signal: AbortSignal) {
  const ctrl = new AbortController()
  const cancel = () => ctrl.abort()
  if (signal.aborted) cancel()
  signal.addEventListener('abort', cancel)
  const timer = setTimeout(cancel, suffix === '?placement=all' ? 30000 : 12000)
  try {
    const response = await fetch(base + suffix, { credentials: 'omit', signal: ctrl.signal })
    if (!response.ok) throw new Error('目录服务暂时不可用 (' + response.status + ')')
    const body = await response.text()
    try {
      return JSON.parse(body)
    } catch {
      throw new Error('目录响应格式异常')
    }
  } catch (error) {
    if (signal.aborted) throw error
    if (ctrl.signal.aborted) throw new Error('目录更新超时')
    if (error instanceof TypeError) throw new Error('网络连接失败')
    throw error
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', cancel)
  }
}
export async function fetchTools(query: string, signal: AbortSignal) {
  if (!query) return nonEmptyCatalog(await request('?placement=all', signal))
  return parseCatalog(await request('?placement=all&q=' + encodeURIComponent(query), signal))
}
export async function fetchRandom(signal: AbortSignal) {
  return z.object({ tool: toolSchema }).parse(await request('/random', signal)).tool
}
