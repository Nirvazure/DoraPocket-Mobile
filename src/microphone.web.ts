export async function capture(
  signal: AbortSignal,
  deliver: (data: ArrayBuffer, rate: number, channels: number) => void,
) {
  if (!navigator.mediaDevices?.getUserMedia) throw Error('请在安全的浏览器环境中开启麦克风')
  const context = new AudioContext()
  let stream: MediaStream | undefined
  let worklet: AudioWorkletNode | undefined
  function stop() {
    stream?.getTracks().forEach((t) => t.stop())
    worklet?.disconnect()
    if (context.state !== 'closed') void context.close().catch(() => {})
  }
  signal.addEventListener('abort', stop, { once: true })
  try {
    await context.resume()
    if (signal.aborted) return
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
    })
    if (signal.aborted) {
      stop()
      return
    }
    await context.audioWorklet.addModule('/pcm.js')
    if (signal.aborted) return
    worklet = new AudioWorkletNode(context, 'pocket-mic')
    worklet.port.onmessage = (event) => {
      if (!signal.aborted) deliver(event.data, context.sampleRate, 1)
    }
    context.createMediaStreamSource(stream).connect(worklet)
    worklet.connect(context.destination)
  } catch {
    stop()
    throw Error('无法录音，请允许浏览器使用麦克风')
  }
}
