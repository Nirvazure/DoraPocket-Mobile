import { useEffect, useRef, useState } from 'react'
import { AppState, Keyboard, Platform } from 'react-native'
import { blank, nextTurn, type Reply, type Turn } from './dialogue'
import { ask, resolveTools } from './assistantApi'
import { listen, type Recognition } from './recognition'
import { speak } from './speak'
import { usePocket } from './pocket'
import type { Tool } from '../catalog'

type Answer = {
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
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') interrupt()
    })
    const hidden = () => {
      if (document.hidden) interrupt()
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
  async function run(turn: Turn, voice: boolean) {
    interrupt()
    Keyboard.dismiss()
    setNotice('')
    const request = new AbortController()
    current.current = request
    const timer = setTimeout(() => request.abort(), 85000)
    const initial: Answer = { turn, voice, pending: true, reply: blank, tools: [] }
    setAnswer(initial)
    try {
      const reply = await ask(turn, request.signal, (part) => {
        if (request === current.current && !part.done) setAnswer({ ...initial, reply: part })
      })
      const tools = reply.ids.length ? await resolveTools(reply.ids, request.signal) : []
      if (current.current !== request) return
      setHistory((prev) => [
        ...prev.slice(-49),
        {
          prompt: turn.skipClarify ? '跳过，直接推荐' : turn.message,
          reply: reply.question || reply.text,
        },
      ])
      setAnswer({ ...initial, reply, tools, pending: false })
      if (voice && usePocket.getState().pocket.autoSpeak) play(reply.text)
    } catch {
      if (current.current !== request) return
      setAnswer({
        ...initial,
        pending: false,
        error: request.signal.aborted ? '等待超时，请重试' : '暂时无法完成推荐，请检查网络后重试',
      })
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
    void run(nextTurn(text, prior, skip), voice)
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
      if (answer) void run(answer.turn, answer.voice)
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
