import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
const mocks = {
  'react-native': "export const Platform={OS:'android'}",
  'expo-crypto': 'export const randomUUID=()=>crypto.randomUUID()',
  'expo-speech-recognition': 'export const ExpoSpeechRecognitionModule=globalThis.testRecognizer',
  './assistantApi': "export const base=''",
  './microphone': "export const capture=()=>{throw Error('real recording is forbidden in tests')}",
}
const listeners = new Map()
const device = {
  isRecognitionAvailable: () => true,
  requestPermissionsAsync: async () => ({ granted: true }),
  start: () => {},
  stop: () => {},
  abort: () => {},
  addListener: (name, cb) => {
    listeners.set(name, cb)
    return { remove: () => listeners.delete(name) }
  },
}
globalThis.testRecognizer = device
const hooks = registerHooks({
  resolve(specifier, ctx, next) {
    if (ctx.parentURL?.endsWith('/src/recognition.ts')) {
      if (Object.hasOwn(mocks, specifier))
        return {
          shortCircuit: true,
          url: 'data:text/javascript,' + encodeURIComponent(mocks[specifier]),
        }
      if (specifier === './speechProtocol') return next('./speechProtocol.ts', ctx)
    }
    return next(specifier, ctx)
  },
})
const { listen } = await import('../src/recognition.ts')
hooks.deregister()
delete globalThis.testRecognizer
async function setup() {
  const results = [],
    errors = []
  const session = listen(false, {
    partial: () => {},
    level: () => {},
    complete: (s) => results.push(s),
    error: (s) => errors.push(s),
  })
  await new Promise((resolve) => setImmediate(resolve))
  return { session, results, errors }
}
const say = (transcript, isFinal = true) =>
  listeners.get('result')({ results: [{ transcript }], isFinal })
test('松手后等待最终文本，不把中间结果发给模型', async () => {
  const { session, results } = await setup()
  say('合', false)
  session.release()
  assert.deepEqual(results, [])
  say('合并')
  say('文档')
  listeners.get('end')()
  assert.deepEqual(results, ['合并文档'])
  assert.equal(listeners.size, 0)
})
test('上滑取消后忽略迟到事件', async () => {
  const { session, results, errors } = await setup()
  const end = listeners.get('end')
  say('取消')
  session.cancel()
  session.release()
  end()
  assert.deepEqual(results, [])
  assert.deepEqual(errors, [])
  assert.equal(listeners.size, 0)
})
test('系统自动结束时仍需松手才发送', async () => {
  const { session, results } = await setup()
  say('语音')
  listeners.get('end')()
  assert.deepEqual(results, [])
  session.release()
  assert.deepEqual(results, ['语音'])
})
test('权限被拒绝后清理资源且不发送', async () => {
  const orig = device.requestPermissionsAsync
  device.requestPermissionsAsync = async () => ({ granted: false })
  try {
    const { results, errors } = await setup()
    assert.deepEqual(results, [])
    assert.match(errors[0], /麦克风/)
    assert.equal(listeners.size, 0)
  } finally {
    device.requestPermissionsAsync = orig
  }
})
