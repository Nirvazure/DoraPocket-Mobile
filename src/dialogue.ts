import { z } from 'zod'

export type Turn = {
  message: string
  anchorPrompt: string
  sessionTurn: number
  skipClarify: boolean
  priorMessages: { role: 'user' | 'assistant'; content: string }[]
}
export function nextTurn(
  message: string,
  previous?: { turn: Turn; question: string },
  skip = false,
): Turn {
  const text = message.trim()
  if (!text || text.length > 500) throw new Error('请把需求控制在 500 字以内')
  const last = previous?.turn
  return {
    message: text,
    anchorPrompt: last?.anchorPrompt ?? text,
    sessionTurn: Math.min(3, (last?.sessionTurn ?? 0) + 1),
    skipClarify: skip,
    priorMessages:
      last && previous
        ? [
            ...last.priorMessages,
            { role: 'user', content: last.message },
            { role: 'assistant', content: previous.question },
          ]
        : [],
  }
}
const phases: Record<string, string> = {
  understanding: '正在理解需求',
  constraining: '正在核对条件',
  recalling: '正在查找道具',
  ranking: '正在比较候选',
  clarifying: '想再确认一下',
  ready: '正在整理建议',
}
const frame = z.object({
  type: z.string(),
  stage: z.string().optional(),
  recommendationSessionId: z.string().min(1).optional(),
  text: z.string().optional(),
  question: z.string().optional(),
  quickReplies: z.array(z.string()).optional(),
  clarificationStatus: z.string().optional(),
  selected_tool: z.object({ toolId: z.string() }).nullish(),
  ui_payload: z
    .object({
      selectionReason: z.string().optional(),
      candidates: z
        .array(
          z.object({
            toolId: z.string().nullish(),
            title: z.string().optional(),
            url: z.string().nullish(),
            reason: z.string().optional(),
            candidateType: z.string().optional(),
            matchAssessment: z
              .object({ requiredConstraintsSatisfied: z.boolean().optional() })
              .nullish(),
          }),
        )
        .optional(),
    })
    .nullish(),
})
export type Reply = {
  phase: string
  text: string
  question: string
  choices: string[]
  ids: string[]
  external: { title: string; url?: string; reason?: string }[]
  externalFirst: boolean
  sessionId?: string
  sessionFailed?: boolean
  done: boolean
}
export const blank: Reply = {
  phase: '正在理解需求',
  text: '',
  question: '',
  choices: [],
  ids: [],
  external: [],
  externalFirst: false,
  done: false,
}
export function cleanText(text: string) {
  return text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/[^\s，。；]+/g, '工具官网')
    .replace(/\*\*|^#+\s*/gm, '')
    .trim()
}
export class RecommendationError extends Error {}
function externalUrl(raw?: string | null) {
  if (!raw) return
  try {
    const u = new URL(raw)
    if (['https:', 'http:'].includes(u.protocol) && u.hostname && !u.username && !u.password)
      return u.href
  } catch {
    return
  }
}

export async function readDialogue(
  response: Response,
  signal: AbortSignal,
  onUpdate: (r: Reply) => void,
) {
  if (response.status === 401) throw new RecommendationError('登录已过期，请重新登录')
  if (!response.ok || !response.body) throw Error('服务暂不可用')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let reply = { ...blank },
    buffer = ''
  try {
    let stage = ''
    while (!reply.sessionId) {
      if (signal.aborted) throw Error('cancelled')
      const { value, done } = await reader.read()
      if (signal.aborted) throw Error('cancelled')
      buffer += decoder.decode(value, { stream: !done })
      const lines = buffer.split('\n')
      buffer = done ? '' : (lines.pop() ?? '')
      for (const line of lines) {
        if (!line.trim()) continue
        const event = frame.parse(JSON.parse(line))
        if (reply.done) {
          if (event.type === 'recommendation_session' && event.recommendationSessionId) {
            reply = { ...reply, sessionId: event.recommendationSessionId }
            onUpdate(reply)
            break
          }
          if (event.type === 'error') {
            reply = { ...reply, sessionFailed: true }
            onUpdate(reply)
            return reply
          }
          continue
        }
        if (event.type === 'error')
          throw new RecommendationError(
            stage === 'ranking'
              ? '本次无法完成工具适配评估，请稍后重试'
              : stage === 'recalling'
                ? '本次无法读取工具库，请稍后重试'
                : '分析暂时不可用，请稍后重试',
          )
        if (event.type === 'progress') {
          stage = event.stage ?? stage
          reply = { ...reply, phase: phases[stage] ?? reply.phase }
        }
        if (event.type === 'clarify')
          reply = {
            ...reply,
            question: event.question ?? '',
            choices: (event.quickReplies ?? []).slice(0, 5),
          }
        if (event.type === 'meta' || event.type === 'done') {
          const candidates = event.ui_payload?.candidates?.filter(
            (c) => c.matchAssessment?.requiredConstraintsSatisfied !== false,
          )
          const ids =
            candidates
              ?.filter((c) => c.candidateType !== 'external_suggestion')
              .flatMap((c) => (c.toolId ? [c.toolId] : [])) ?? reply.ids
          const primary = event.selected_tool?.toolId
          reply = {
            ...reply,
            external:
              candidates?.flatMap((c) =>
                c.candidateType === 'external_suggestion' && c.title
                  ? [{ title: c.title, reason: c.reason, url: externalUrl(c.url) }]
                  : [],
              ) ?? reply.external,
            externalFirst: candidates
              ? !primary && candidates[0]?.candidateType === 'external_suggestion'
              : reply.externalFirst,
            // Do not open an alternative under an explanation written for a filtered primary.
            ids:
              primary && candidates && !ids.includes(primary)
                ? []
                : [...new Set(primary ? [primary, ...ids] : ids)],
          }
        }
        if (event.type === 'delta') reply = { ...reply, text: reply.text + (event.text ?? '') }
        if (event.type === 'done') {
          const text = cleanText(
            event.text || reply.text || reply.question || event.ui_payload?.selectionReason || '',
          )
          const question = event.clarificationStatus === 'clarifying' ? reply.question || text : ''
          if (!text) throw Error('空回复')
          reply = { ...reply, text, question, ids: question ? [] : reply.ids, done: true }
        }
        onUpdate(reply)
        if (reply.done && reply.question) return reply
      }
      if (done) break
    }
    if (!reply.done) throw Error('响应中断')
    return reply
  } catch (error) {
    if (!reply.done || signal.aborted) throw error
    reply = { ...reply, sessionFailed: true }
    onUpdate(reply)
    return reply
  } finally {
    void reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

export function orderTools<T extends { id: string; platform: string }>(
  ids: string[],
  byId: Map<string, T>,
) {
  const primary = byId.get(ids[0])
  if (!primary) return []
  const rest = ids.slice(1).flatMap((id) => byId.get(id) ?? [])
  const priority = (t: T) => (['mobile', 'mixed', 'web'].includes(t.platform) ? 0 : 1)
  return [primary, ...rest.sort((a, b) => priority(a) - priority(b))]
}

export type Action = 'opened' | 'saved'
export function createTurnActions(
  send: (input: { recommendationSessionId: string; toolId: string; action: Action }) => void,
) {
  const pending = new Map<Action, string>()
  let session: string | undefined
  return {
    record(action: Action, toolId: string) {
      if (session) send({ recommendationSessionId: session, toolId, action })
      else pending.set(action, toolId)
    },
    resolve(id: string) {
      if (session) return
      session = id
      for (const [action, toolId] of pending) send({ recommendationSessionId: id, toolId, action })
      pending.clear()
    },
  }
}
