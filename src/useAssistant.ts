import { useEffect, useRef, useState } from 'react'
import { AppState, Keyboard, Platform } from 'react-native'
import {
  blank,
  nextTurn,
  createTurnActions,
  RecommendationError,
  type Reply,
  type Turn,
} from './dialogue'
import { turnPreferences } from './RecommendationSettings'
import { ask, resolveTools, postRecommendation } from './assistantApi'
import { listen, type Recognition } from './recognition'
import { speak } from './speak'
import { usePocket } from './pocket'
import type { Tool } from '../catalog'

type Answer = {
  actions: ReturnType<typeof createTurnActions>
  preferences: ReturnType<typeof turnPreferences>
  turn: Turn
  reply: Reply
  tools: Tool[]
  error?: string
  pending: boolean
  voice: boolean
}
export type Exchange = { prompt: string; reply: string }
type Input = { text: string; level: number; finishing: boolean }
export function useAssistant(active: boolean) {
  const [history, setHistory] = useState<Exchange[]>([])
  const [answer, setAnswer] = useState<Answer>()
  const [record, setRecord] = useState<Input>()
  const [speaking, setSpeaking] = useState(false)
  const [notice, setNotice] = useState('')
  const current = useRef<AbortController | null>(null)
  const keepSession = useRef(false)
  const recognition = useRef<Recognition | null>(null)
  const playback = useRef<(() => void) | null>(null)
  function stopSpeech() {
    playback.current?.()
    playback.current = null
    setSpeaking(false)
  }
  function play(text: string) {
    stopSpeech()
    setNotice('')
    setSpeaking(true)
    playback.current = speak(text, usePocket.getState().pocket.cloud, (error) => {
      setSpeaking(false)
      if (error) setNotice(error)
    })
  }
  function cancelRecording() {
    recognition.current?.cancel()
    recognition.current = null
    setRecord(undefined)
  }
  function interrupt() {
    if (current.current) {
      current.current.abort()
      current.current = null
      setAnswer((a) => (a?.pending ? { ...a, pending: false, error: '已停止生成' } : a))
    }
    cancelRecording()
    stopSpeech()
  }
  function reset() {
    interrupt()
    setNotice('')
    setAnswer(undefined)
  }
  useEffect(() => {
    if (!active) reset()
  }, [active])
  useEffect(() => {
    function pause() {
      if (!keepSession.current) interrupt()
      else {
        cancelRecording()
        stopSpeech()
      }
    }
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') pause()
    })
    const hidden = () => {
      if (document.hidden) pause()
    }
    if (Platform.OS === 'web') document.addEventListener('visibilitychange', hidden)
    return () => {
      sub.remove()
      if (Platform.OS === 'web') document.removeEventListener('visibilitychange', hidden)
      current.current?.abort()
      recognition.current?.cancel()
      playback.current?.()
    }
  }, [])
  async function run(
    turn: Turn,
    voice: boolean,
    preferences = turnPreferences(usePocket.getState().owner),
  ) {
    const { owner } = usePocket.getState()
    keepSession.current = false
    interrupt()
    Keyboard.dismiss()
    setNotice('')
    const request = new AbortController()
    current.current = request
    const timer = setTimeout(() => request.abort(), 85000)
    const actions = createTurnActions((input) => {
      if (!owner || usePocket.getState().owner !== owner) return
      void postRecommendation('session-action', input).catch(() => {
        setAnswer((a) =>
          a?.actions === actions ? { ...a, reply: { ...a.reply, sessionFailed: true } } : a,
        )
      })
    })
    const initial: Answer = {
      turn,
      voice,
      preferences,
      actions,
      pending: true,
      reply: blank,
      tools: [],
    }
    setAnswer(initial)
    let ids: string[] = []
    let enrichment: Promise<void> | undefined
    let completed = false
    const active = () => current.current === request && usePocket.getState().owner === owner
    try {
      await ask(turn, owner, preferences, request.signal, (part) => {
        if (!active()) return
        if (part.sessionId) actions.resolve(part.sessionId)
        const changed = ids.length !== part.ids.length || ids.some((id, i) => part.ids[i] !== id)
        setAnswer((a) =>
          a?.actions === actions
            ? { ...a, reply: part, pending: !part.done, tools: changed ? [] : a.tools }
            : a,
        )
        if (changed) {
          ids = part.ids
          const requested = ids
          const preview = (tools: Tool[]) => {
            if (!active() || requested !== ids || request.signal.aborted) return
            setAnswer((a) => (a?.actions === actions ? { ...a, tools } : a))
          }
          enrichment = ids.length
            ? resolveTools(ids, request.signal, preview).then(preview)
            : undefined
        }
        if (part.ids.length || part.externalFirst || part.done) keepSession.current = true
        if (part.done && !completed) {
          completed = true
          setHistory((prev) => [
            ...prev.slice(-49),
            {
              prompt: turn.skipClarify ? '跳过，直接推荐' : turn.message,
              reply: part.question || part.text,
            },
          ])
          if (
            voice &&
            usePocket.getState().pocket.autoSpeak &&
            AppState.currentState === 'active' &&
            (Platform.OS !== 'web' || !document.hidden)
          )
            play(part.text)
        }
      })
      await enrichment
      if (active() && ids.length)
        setAnswer((a) =>
          a?.actions === actions && !a.tools.length && !a.reply.externalFirst
            ? { ...a, error: '首选工具暂时无法加载，请重试' }
            : a,
        )
    } catch (error) {
      if (!active()) return
      setAnswer((a) =>
        a?.actions === actions
          ? {
              ...a,
              pending: false,
              ...(completed
                ? { reply: { ...a.reply, sessionFailed: true } }
                : {
                    error: request.signal.aborted
                      ? '等待超时，请重试'
                      : error instanceof RecommendationError
                        ? error.message
                        : '暂时无法完成推荐，请检查网络后重试',
                  }),
            }
          : a,
      )
    } finally {
      clearTimeout(timer)
      if (current.current === request) current.current = null
    }
  }
  function send(text: string, voice = false, skip = false) {
    if (!text.trim()) return
    if (text.trim().length > 500) {
      setNotice('内容太长，请缩短到 500 字以内')
      return
    }
    const prior = answer?.reply.question
      ? { turn: answer.turn, question: answer.reply.question }
      : undefined
    void run(nextTurn(text, prior, skip), voice, prior ? answer?.preferences : undefined)
  }
  function start() {
    if (recognition.current || current.current) return
    setNotice('')
    stopSpeech()
    setRecord({ text: '', level: 0, finishing: false })
    recognition.current = listen(usePocket.getState().pocket.cloud, {
      partial: (text) => setRecord((prev) => prev && { ...prev, text }),
      level: (level) => setRecord((prev) => prev && { ...prev, level }),
      complete: (text) => {
        recognition.current = null
        setRecord(undefined)
        send(text, true)
      },
      error: (message) => {
        recognition.current = null
        setRecord(undefined)
        setNotice(message)
      },
    })
  }
  function release() {
    setRecord((prev) => prev && { ...prev, finishing: true })
    recognition.current?.release()
  }
  return {
    clearHistory: () => {
      reset()
      setHistory([])
    },
    history,
    answer,
    record,
    notice,
    speaking,
    start,
    release,
    cancelRecording,
    send,
    reset,
    interrupt,
    stopSpeech,
    replay: () => {
      if (answer) play(answer.reply.text)
    },
    retry: () => {
      if (answer) void run(answer.turn, answer.voice, answer.preferences)
    },
    status: record
      ? record.finishing
        ? '正在识别'
        : '正在听'
      : answer?.pending
        ? answer.reply.phase
        : speaking
          ? '正在播报'
          : answer?.reply.question
            ? '等你补充'
            : answer?.tools.length
              ? '找到道具了'
              : 'Dora 待命中',
  }
}
export type Assistant = ReturnType<typeof useAssistant>
