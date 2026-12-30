import { Platform } from 'react-native'
import { randomUUID } from 'expo-crypto'
import { ExpoSpeechRecognitionModule as system } from 'expo-speech-recognition'
import { base } from './assistantApi'
import { capture } from './microphone'
import { command, levelOf, pcmConverter, speechFrame } from './speechProtocol'

export type Recognition = { release: () => void; cancel: () => void }
type Events = {
  partial: (text: string) => void
  level: (n: number) => void
  complete: (s: string) => void
  error: (s: string) => void
}
const uid = () => randomUUID().replaceAll('-', '')
const gateway = 'wss://nls-gateway-cn-shanghai.aliyuncs.com/ws/v1'

export function listen(cloud: boolean, events: Events): Recognition {
  const abort = new AbortController(),
    mic = new AbortController()
  const { signal } = abort
  let released = false,
    ended = false,
    started = false,
    final = '',
    draft = ''
  let timer = setTimeout(() => fail('录音已超时，请分段说话'), 60000)
  let finish = () => {}
  let dispose = () => {}
  const transcript = () => (final + draft).trim()
  function cancel() {
    if (signal.aborted) return
    clearTimeout(timer)
    abort.abort()
    mic.abort()
    dispose()
  }
  function fail(message: string) {
    if (signal.aborted) return
    cancel()
    events.error(message)
  }
  function done() {
    if (signal.aborted) return
    ended = true
    if (!released) return
    const text = transcript()
    if (!text) {
      fail('没听清，请再说一次')
      return
    }
    cancel()
    events.complete(text)
  }
  function release() {
    if (signal.aborted || released) return
    released = true
    if (ended) {
      done()
      return
    }
    if (!started) {
      fail('录音还未就绪，请重新按住说话')
      return
    }
    clearTimeout(timer)
    timer = setTimeout(() => fail('语音识别超时，请重试'), 8500)
    try {
      finish()
    } catch {
      fail('结束录音失败，请重试')
    }
  }
  async function device() {
    if (!system.isRecognitionAvailable()) throw Error('当前设备不支持系统语音识别，请使用文字输入')
    if (Platform.OS !== 'web') {
      const perm = await system.requestPermissionsAsync()
      if (signal.aborted) return
      if (!perm.granted) throw Error('请在系统设置中允许麦克风和语音识别')
    }
    const subs = [
      system.addListener('start', () => {
        if (!signal.aborted) events.partial('')
      }),
      system.addListener('result', (ev) => {
        if (signal.aborted) return
        draft = ev.results[0]?.transcript ?? ''
        if (ev.isFinal) {
          final += draft
          draft = ''
        }
        events.partial(transcript())
      }),
      system.addListener('volumechange', (ev) => {
        if (!signal.aborted) events.level(Math.min(1, Math.max(0, ev.value / 10)))
      }),
      system.addListener('error', (ev) => {
        if (ev.error === 'not-allowed') fail('请在设置中允许麦克风和语音识别')
        else if (ev.error === 'no-speech') fail('没听清，请再说一次')
        else fail('系统识别暂不可用，请检查网络或改用文字')
      }),
      system.addListener('end', done),
    ]
    dispose = () => {
      subs.forEach((sub) => sub.remove())
      if (started && !ended) {
        try {
          system.abort()
        } catch {
          /* The platform may already have torn down the session. */
        }
      }
    }
    finish = () => system.stop()
    started = true
    system.start({
      lang: 'zh-CN',
      interimResults: true,
      maxAlternatives: 1,
      continuous: true,
      volumeChangeEventOptions: { enabled: true, intervalMillis: 90 },
    })
  }
  async function aliyun() {
    const tokenRequest = fetch(base + '/api/aliyun/nls-token', { credentials: 'omit', signal })
      .then(async (r) => (r.ok ? await r.json() : null))
      .catch(() => null)
    const convert = pcmConverter(),
      task = uid()
    let ready = false,
      sentStop = false,
      lastLevel = 0
    const queue: Int16Array[] = []
    let socket: WebSocket | undefined
    function flush() {
      if (signal.aborted || !ready || socket?.readyState !== WebSocket.OPEN) return
      while (queue.length) socket.send(queue.shift()!.buffer as ArrayBuffer)
      if (released && !sentStop) {
        sentStop = true
        socket.send(command(false, key, task, uid()))
      }
    }
    let key = ''
    await capture(mic.signal, (data, rate, channels) => {
      if (signal.aborted || released) return
      try {
        const samples = convert(data, rate, channels)
        if (Date.now() - lastLevel > 80) {
          events.level(levelOf(samples))
          lastLevel = Date.now()
        }
        if (queue.length >= 180) {
          fail('连接语音服务超时')
          return
        }
        queue.push(samples)
        flush()
      } catch {
        fail('语音传输失败，请重试')
      }
    })
    if (signal.aborted) return
    started = true
    finish = () => {
      mic.abort()
      flush()
    }
    const auth = await tokenRequest
    if (signal.aborted) return
    if (!auth?.token || !auth.appkey || auth.wsUrl !== gateway)
      throw Error('语音服务尚未就绪，请切换到系统语音')
    key = auth.appkey
    const ws = new WebSocket(gateway + '?token=' + encodeURIComponent(auth.token))
    socket = ws
    dispose = () => {
      ws.onmessage = ws.onerror = ws.onclose = ws.onopen = null
      ws.close()
    }
    ws.onopen = () => {
      if (!signal.aborted) ws.send(command(true, key, task, uid()))
    }
    ws.onmessage = (ev) => {
      if (signal.aborted || typeof ev.data !== 'string') return
      try {
        const { name, text } = speechFrame(ev.data)
        if (name === 'TranscriptionStarted') {
          ready = true
          flush()
        }
        if (name === 'TranscriptionResultChanged') {
          draft = text
          events.partial(transcript())
        }
        if (name === 'SentenceEnd') {
          final += text
          draft = ''
          events.partial(transcript())
        }
        if (name === 'TranscriptionCompleted') done()
      } catch (e) {
        fail(
          e instanceof Error && e.message.startsWith('阿里云')
            ? e.message
            : '识别失败，请重试或切换系统语音',
        )
      }
    }
    ws.onerror = () => fail('语音连接失败，请检查网络')
    ws.onclose = () => {
      if (!ended) fail('语音连接已中断，请重试')
    }
  }
  void (cloud ? aliyun() : device()).catch((e) =>
    fail(
      e instanceof Error && /^[\u4e00-\u9fff]/.test(e.message)
        ? e.message
        : '麦克风启动失败，请检查权限',
    ),
  )
  return { cancel, release }
}
