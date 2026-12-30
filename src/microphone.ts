import { AudioModule, requestRecordingPermissionsAsync, setAudioModeAsync } from 'expo-audio'
export async function capture(
  signal: AbortSignal,
  deliver: (data: ArrayBuffer, rate: number, channels: number) => void,
) {
  const permission = await requestRecordingPermissionsAsync()
  if (signal.aborted) return
  if (!permission.granted) throw Error('没有麦克风权限，请在设置中允许录音')
  await setAudioModeAsync({
    allowsRecording: true,
    playsInSilentMode: true,
    shouldPlayInBackground: false,
  })
  if (signal.aborted) {
    await setAudioModeAsync({ allowsRecording: false })
    return
  }
  const stream = new AudioModule.AudioStream({ sampleRate: 16000, channels: 1, encoding: 'int16' })
  const sub = stream.addListener('audioStreamBuffer', (b) => {
    if (!signal.aborted) deliver(b.data, b.sampleRate, b.channels)
  })
  let stopped = false
  function stop() {
    if (stopped) return
    stopped = true
    sub.remove()
    try {
      stream.stop()
    } finally {
      stream.release()
      void setAudioModeAsync({ allowsRecording: false }).catch(() => {})
    }
  }
  try {
    await stream.start()
  } catch {
    stop()
    throw Error('无法启动录音，请检查麦克风是否被占用')
  }
  if (signal.aborted) stop()
  else signal.addEventListener('abort', stop, { once: true })
}
