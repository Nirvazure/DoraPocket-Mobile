class PocketMic extends AudioWorkletProcessor {
  constructor() {
    super()
    this.frame = new Int16Array(2048)
    this.i = 0
  }
  process(inputs) {
    const input = inputs[0]?.[0]
    if (input)
      for (const value of input) {
        this.frame[this.i++] = Math.max(-32768, Math.min(32767, value * 32768))
        if (this.i === this.frame.length) {
          this.port.postMessage(this.frame.buffer)
          this.i = 0
        }
      }
    return true
  }
}
registerProcessor('pocket-mic', PocketMic)
