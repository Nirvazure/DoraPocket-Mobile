import { Platform } from 'react-native'
import * as Speech from 'expo-speech'
import { createAudioPlayer } from 'expo-audio'
import { audioFile } from './audioFile'
import { base } from './assistantApi'
import { cleanText } from './dialogue'

export function speak(input: string, cloud: boolean, finish: (error?: string) => void) {
  const text = cleanText(input).slice(0, 280)
  const abort = new AbortController()
  let cleanup = () => {}
  const timer = setTimeout(() => stop('播报超时，请稍后重试'), 75000)
  function stop(error?: string) {
    if (abort.signal.aborted) return
    abort.abort()
    clearTimeout(timer)
    cleanup()
    finish(error)
  }
  function system() {
    if (abort.signal.aborted) return
    if (
      Platform.OS === 'web' &&
      (typeof speechSynthesis === 'undefined' || typeof SpeechSynthesisUtterance === 'undefined')
    ) {
      stop('浏览器暂不支持语音播报')
      return
    }
    cleanup = () => {
      void Speech.stop().catch(() => {})
    }
    try {
      Speech.speak(text, {
        language: 'zh-CN',
        rate: 1,
        onDone: () => stop(),
        onStopped: () => stop(),
        onError: () => stop('系统无法播报，请检查中文语音包'),
      })
    } catch {
      stop('设备暂不支持语音播报')
    }
  }
  async function remote() {
    const r = await fetch(base + '/api/aliyun/tts', {
      method: 'POST',
      credentials: 'omit',
      signal: abort.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    })
    if (!r.ok || r.headers.get('content-type')?.includes('json')) throw Error('tts')
    const bytes = await r.arrayBuffer()
    if (abort.signal.aborted) return
    if (!bytes.byteLength || new Uint8Array(bytes)[0] === 123) throw Error('tts')
    const audio = audioFile(bytes)
    cleanup = audio.remove
    const player = createAudioPlayer(audio.uri)
    const sub = player.addListener('playbackStatusUpdate', (status) => {
      if (status.didJustFinish) stop()
      else if (status.error) stop('播放失败，请切换到系统语音')
    })
    cleanup = () => {
      sub.remove()
      player.remove()
      audio.remove()
    }
    player.play()
  }
  if (cloud)
    void remote().catch(() => {
      if (!abort.signal.aborted) {
        cleanup()
        system()
      }
    })
  else system()
  return () => stop()
}
