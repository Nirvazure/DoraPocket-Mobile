import { z } from 'zod'
import type { Tool } from '../catalog'

export const redirect = 'cn.nirvazure.dorapocket://auth/callback'
export const preview = 'http://localhost:8097/'
export const identity = z.object({
  subject: z.string().uuid(),
  nickname: z.string(),
  avatarSrc: z.string().nullable(),
  email: z.string().nullable(),
  bio: z.string().nullable(),
  company: z.string().nullable(),
  website: z.string().nullable(),
})
export type ProfileData = z.infer<typeof identity>
export const grant = z.object({
  subject: z.string().uuid(),
  refresh: z.string().min(1),
  access: z.string().min(1),
  expiresIn: z.number().positive(),
})
export const attempt = z.object({
  state: z.string().regex(/^[a-f0-9]{32}$/),
  verifier: z.string().min(43),
  created: z.number(),
})
export function callbackCode(
  value: string,
  pending: z.infer<typeof attempt>,
  web: boolean,
  now = Date.now(),
) {
  const url = new URL(value)
  const prefix = web ? preview : redirect
  if (value.split(/[?#]/)[0] !== prefix || now - pending.created > 600000 || now < pending.created)
    return null
  const params = web ? new URLSearchParams(url.hash.slice(1)) : url.searchParams
  if (
    params.has('error') ||
    params.getAll('state').length !== 1 ||
    params.get('state') !== pending.state ||
    params.getAll('code').length !== 1
  )
    return null
  return params.get('code') || null
}
export type Change = { id: string; save: boolean; itemId?: string; updatedAt?: number }
export function snapshotOperations(changes: Change[]) {
  return {
    version: 2,
    add: changes.filter((c) => c.save).map((c) => c.id),
    remove: changes.flatMap(({ id, save, itemId, updatedAt }) =>
      !save && itemId && updatedAt !== undefined ? [{ id, itemId, updatedAt }] : [],
    ),
  }
}
// Legacy servers cannot compare a collection version. Never downgrade a removal.
export class UnsupportedSnapshot extends Error {}
export async function exchangeSnapshot(
  changes: Change[],
  send: (payload: unknown) => Promise<unknown>,
) {
  const payload = snapshotOperations(changes)
  try {
    return { legacy: false, data: await send(payload) }
  } catch (error) {
    if (!(error instanceof UnsupportedSnapshot)) throw error
    return { legacy: true, data: await send({ add: payload.add, remove: [] }) }
  }
}
export function pendingChanges(changes: Change[], batch: Change[], legacy: boolean) {
  return changes.filter((c) => !batch.includes(c) || (legacy && !c.save))
}
export function enqueue(queue: Change[], id: string, save: boolean) {
  return [...queue.filter((item) => item.id !== id), { id, save }]
}
export function operations(changes: Change[]) {
  return {
    add: changes.filter((c) => c.save).map((c) => c.id),
    remove: changes.filter((c) => !c.save).map((c) => c.id),
  }
}
export function reconcile(remote: Tool[], local: Tool[], queue: Change[]) {
  const byId = new Map(remote.map((t) => [t.id, t]))
  for (const change of queue) {
    if (!change.save) byId.delete(change.id)
    else {
      const saved = local.find((t) => t.id === change.id)
      if (saved && !byId.has(change.id)) byId.set(change.id, saved)
    }
  }
  return [...byId.values()]
}
export function withoutConfirmed(guest: Tool[], requested: string[], confirmed: Tool[]) {
  const successful = new Set(confirmed.map((t) => t.id))
  return guest.filter((t) => !requested.includes(t.id) || !successful.has(t.id))
}
