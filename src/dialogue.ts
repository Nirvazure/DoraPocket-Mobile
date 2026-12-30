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
  done: boolean
}
export const blank: Reply = {
  phase: '正在理解需求',
  text: '',
  question: '',
  choices: [],
  ids: [],
  done: false,
}
export function cleanText(text: string) {
  return text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/[^\s，。；]+/g, '工具官网')
    .replace(/\*\*|^#+\s*/gm, '')
    .trim()
}
export async function readDialogue(
  response: Response,
  signal: AbortSignal,
  onUpdate: (r: Reply) => void,
) {
  if (!response.ok || !response.body) throw Error('服务暂不可用')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let reply = { ...blank },
    buffer = ''
  try {
    while (!reply.done) {
      if (signal.aborted) throw Error('cancelled')
      const { value, done } = await reader.read()
      if (signal.aborted) throw Error('cancelled')
      buffer += decoder.decode(value, { stream: !done })
      const lines = buffer.split('\n')
      buffer = done ? '' : (lines.pop() ?? '')
      for (const line of lines) {
        if (!line.trim()) continue
        const event = frame.parse(JSON.parse(line))
        if (event.type === 'error') throw Error('生成失败')
        if (event.type === 'progress')
          reply = { ...reply, phase: phases[event.stage ?? ''] ?? reply.phase }
        if (event.type === 'clarify')
          reply = {
            ...reply,
            question: event.question ?? '',
            choices: (event.quickReplies ?? []).slice(0, 5),
          }
        if (event.type === 'meta' || event.type === 'done') {
          const candidates = event.ui_payload?.candidates
          const ids =
            candidates
              ?.filter(
                (c) =>
                  c.candidateType !== 'external_suggestion' &&
                  c.matchAssessment?.requiredConstraintsSatisfied !== false,
              )
              .flatMap((c) => (c.toolId ? [c.toolId] : [])) ?? reply.ids
          const primary = event.selected_tool?.toolId
          reply = {
            ...reply,
            ids: [
              ...new Set(
                primary && (!candidates || ids.includes(primary)) ? [primary, ...ids] : ids,
              ),
            ],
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
        if (reply.done) break
      }
      if (done) break
    }
    if (!reply.done) throw Error('响应中断')
    return reply
  } finally {
    void reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}
