import { Platform } from 'react-native'
import { AuthRequest } from 'expo-auth-session'
import { randomUUID } from 'expo-crypto'
import { z } from 'zod'
import { toolSchema } from '../catalog'
import {
  attempt,
  callbackCode,
  grant,
  identity,
  operations,
  preview,
  redirect,
  type Change,
} from './accountModel'
import { authorize, initialCallback, readSecret, writeSecret } from './credentials'

const web = Platform.OS === 'web'
const api = (web ? '' : 'https://dorapocket.nirvazure.cn') + '/api/mobile/'
const sessionKey = 'dorapocket.session.v1',
  pendingKey = 'dorapocket.pkce.v1'
const stored = z.object({ subject: z.string().uuid(), refresh: z.string().min(1) })
const snapshot = z.object({
  profile: identity,
  tools: z.array(toolSchema),
  unavailable: z.array(z.string()),
})
type Session = z.infer<typeof stored> & { access: string; until: number }
let session: Session | null = null
export class Expired extends Error {}
export class NotPublished extends Error {}
export class Cancelled extends Error {}
async function post(route: 'auth' | 'pocket', body: unknown, access?: string) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 25000)
  try {
    const response = await fetch(api + route, {
      method: 'POST',
      credentials: 'omit',
      redirect: 'error',
      signal: ctrl.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(access ? { Authorization: 'Bearer ' + access } : {}),
      },
      body: JSON.stringify(body),
    })
    if (response.status === 401) throw new Expired()
    if (response.status === 404 || response.status === 405) throw new NotPublished()
    if (!response.ok) throw Error('暂时无法连接账号服务')
    return await response.json()
  } finally {
    clearTimeout(timer)
  }
}
async function accept(raw: unknown, expected?: string) {
  const { subject, access, refresh, expiresIn } = grant.parse(raw)
  if (expected && expected !== subject) throw new Expired()
  await writeSecret(sessionKey, JSON.stringify({ subject, refresh }))
  session = { subject, access, refresh, until: Date.now() + expiresIn * 1000 }
  return subject
}
async function exchange(url: string) {
  const value = await readSecret(pendingKey)
  if (!value) throw new Cancelled()
  const pending = attempt.parse(JSON.parse(value))
  const code = callbackCode(url, pending, web)
  if (!code) throw new Cancelled()
  await writeSecret(pendingKey, null)
  return accept(await post('auth', { action: 'exchange', code, verifier: pending.verifier }))
}
export async function login() {
  const state = randomUUID().replaceAll('-', '')
  const auth = new AuthRequest({
    clientId: 'dorapocket',
    redirectUri: web ? preview : redirect,
    state,
    usePKCE: true,
  })
  await auth.getAuthRequestConfigAsync()
  if (!auth.codeVerifier || !auth.codeChallenge) throw Error('PKCE unavailable')
  const result = await post('auth', {
    action: 'start',
    platform: web ? 'preview' : 'native',
    state,
    challenge: auth.codeChallenge,
  })
  const target = new URL(result.url)
  if (
    target.protocol !== 'https:' ||
    !target.hostname.endsWith('.supabase.co') ||
    target.pathname !== '/auth/v1/authorize' ||
    target.searchParams.get('code_challenge') !== auth.codeChallenge
  )
    throw Error('Unexpected auth host')
  await writeSecret(
    pendingKey,
    JSON.stringify({ state, verifier: auth.codeVerifier, created: Date.now() }),
  )
  const url = await authorize(target.href)
  if (!url) {
    if (!web) await writeSecret(pendingKey, null)
    throw new Cancelled()
  }
  return exchange(url)
}
export async function restoreSession() {
  const raw = await readSecret(sessionKey)
  if (raw) {
    const { subject, refresh } = stored.parse(JSON.parse(raw))
    session = { subject, refresh, access: '', until: 0 }
    return subject
  }
  const url = await initialCallback()
  if (url?.startsWith(web ? preview + '#state=' : redirect + '?')) return exchange(url)
  return null
}
async function token(owner: string, force = false) {
  const current = session
  if (!current || current.subject !== owner) throw new Expired()
  if (!force && current.until > Date.now() + 60000) return current.access
  const data = await post('auth', { action: 'refresh', refresh: current.refresh })
  if (session !== current) throw new Cancelled()
  await accept(data, owner)
  return session!.access
}
export async function syncRemote(owner: string, changes: Change[]) {
  const payload = operations(changes)
  const jwt = await token(owner)
  let result
  try {
    result = await post('pocket', payload, jwt)
  } catch (e) {
    if (!(e instanceof Expired)) throw e
    result = await post('pocket', payload, await token(owner, true))
  }
  const verified = snapshot.parse(result)
  if (verified.profile.subject !== owner) throw new Expired()
  return verified
}
export async function logout(revoke = true) {
  let access = ''
  if (revoke && session) {
    try {
      access = await token(session.subject)
    } catch {
      /* Still clear credentials offline. */
    }
  }
  await writeSecret(sessionKey, null)
  session = null
  await writeSecret(pendingKey, null)
  if (!access) return false
  try {
    await post('auth', { action: 'logout' }, access)
    return true
  } catch {
    return false
  }
}
