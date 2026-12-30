// Aliyun's real-time SpeechTranscriber protocol uses one task ID per utterance.
export function command(start: boolean, appkey: string, task_id: string, message_id: string) {
  return JSON.stringify({
    header: {
      appkey,
      task_id,
      message_id,
      namespace: 'SpeechTranscriber',
      name: start ? 'StartTranscription' : 'StopTranscription',
    },
    ...(start
      ? {
          payload: {
            format: 'pcm',
            sample_rate: 16000,
            enable_intermediate_result: true,
            enable_punctuation_prediction: true,
            enable_inverse_text_normalization: true,
          },
        }
      : {}),
  })
}
export function speechFrame(raw: string) {
  const { header, payload } = JSON.parse(raw)
  if (header?.status === 40000010) throw Error('阿里云语音暂不可用，请在个人中心切换到系统语音')
  if (!header || header.name === 'TaskFailed' || (header.status && header.status !== 20000000))
    throw Error('语音识别失败，请重试或切换到系统语音')
  return {
    name: header.name as string,
    text: typeof payload?.result === 'string' ? (payload.result as string) : '',
  }
}

// Preserve fractional positions across hardware buffer boundaries.
export function pcmConverter() {
  let phase = 0,
    total = 0,
    count = 0
  return (data: ArrayBuffer, rate: number, channels: number) => {
    if (!rate || rate < 16000 || !channels) throw Error('当前录音格式不支持，请切换到系统语音')
    const samples = new Int16Array(data)
    if (rate === 16000 && channels === 1) return samples
    const out = new Int16Array(Math.ceil(((samples.length / channels) * 16000) / rate) + 1)
    let n = 0
    for (let i = 0; i < samples.length; i += channels) {
      total += samples[i]
      count++
      phase += 16000
      if (phase >= rate) {
        out[n++] = Math.round(total / count)
        total = count = 0
        phase -= rate
      }
    }
    return out.slice(0, n)
  }
}
export const levelOf = (samples: Int16Array) => {
  let power = 0
  for (const x of samples) power += x * x
  return Math.min(1, Math.sqrt(power / Math.max(1, samples.length)) / 5000)
}
