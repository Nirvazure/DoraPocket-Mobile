import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readDialogue, nextTurn, cleanText } from '../src/dialogue.ts'
import { command, speechFrame, levelOf, pcmConverter } from '../src/speechProtocol.ts'
const read = (frames, cb = () => {}, signal = new AbortController().signal) => {
  const bytes = new TextEncoder().encode(frames.map((f) => JSON.stringify(f)).join('\r\n'))
  const res = new Response(
    new ReadableStream({
      start(c) {
        for (const n of bytes) c.enqueue(new Uint8Array([n]))
        c.close()
      },
    }),
  )
  return readDialogue(res, signal, cb)
}
test('多字节分片、末尾无换行、候选 ID 和 done 后的保存失败', async () => {
  const partial = []
  const result = await read(
    [
      { type: 'progress', stage: 'ranking' },
      { type: 'delta', text: '合并' },
      { type: 'delta', text: '文件' },
      {
        type: 'done',
        text: '合并文件',
        selected_tool: { toolId: 'b' },
        ui_payload: {
          candidates: [
            { toolId: 'a' },
            { toolId: 'b' },
            { toolId: 'x', candidateType: 'external_suggestion' },
          ],
        },
      },
      { type: 'error' },
    ],
    (v) => partial.push(v.text),
  )
  assert.deepEqual(result.ids, ['b', 'a'])
  assert.equal(partial[1], '合并')
  assert.equal(result.text, '合并文件')
  assert.equal(cleanText('**使用** [示例](https://example.org)'), '使用 示例')
})
test('补充需求保留首轮与对话，跳过后到第三轮', async () => {
  const turn = nextTurn('找一个工具')
  const r = await read([
    { type: 'clarify', question: '做什么？', quickReplies: ['写作'] },
    { type: 'done', clarificationStatus: 'clarifying', text: '做什么？' },
  ])
  assert.equal(r.question, '做什么？')
  assert.deepEqual(r.choices, ['写作'])
  const second = nextTurn('写作', { turn, question: r.question })
  const third = nextTurn('跳过', { turn: second, question: '预算？' }, true)
  assert.equal(third.anchorPrompt, turn.message)
  assert.deepEqual(
    third.priorMessages.map((m) => m.content),
    ['找一个工具', '做什么？', '写作', '预算？'],
  )
  assert.equal(third.sessionTurn, 3)
  assert.equal(third.skipClarify, true)
})
test('断流、服务异常和取消都不会发布完成结果', async () => {
  await assert.rejects(read([{ type: 'delta', text: '一半' }]))
  await assert.rejects(read([{ type: 'error', error: 'internal' }]))
  const controller = new AbortController()
  await assert.rejects(
    read(
      [
        { type: 'delta', text: '部分' },
        { type: 'done', text: '终态' },
      ],
      () => controller.abort(),
      controller.signal,
    ),
  )
})
test('语音帧命令保持任务 ID，识别到期明确失败', () => {
  const start = JSON.parse(command(true, 'key', 'task', 'msg1')),
    stop = JSON.parse(command(false, 'key', 'task', 'msg2'))
  assert.equal(start.header.namespace, 'SpeechTranscriber')
  assert.equal(start.header.task_id, stop.header.task_id)
  assert.equal(stop.header.name, 'StopTranscription')
  assert.equal(start.payload.sample_rate, 16000)
  assert.throws(() => speechFrame('{"header":{"status":40000010}}'), /系统语音/)
  assert.equal(
    speechFrame('{"header":{"name":"SentenceEnd","status":20000000},"payload":{"result":"你好"}}')
      .text,
    '你好',
  )
})
test('44.1 kHz 分块重采样准确、单声道与静音检测', () => {
  const convert = pcmConverter()
  let count = 0
  for (let i = 0; i < 44100; i += 128)
    count += convert(new Int16Array(Math.min(128, 44100 - i)).buffer, 44100, 1).length
  assert.equal(count, 16000)
  assert.equal(levelOf(new Int16Array(48)), 0)
  assert.equal(levelOf(new Int16Array([12000])), 1)
  assert.deepEqual([...convert(new Int16Array([5, 10, 2, 13]).buffer, 16000, 2)], [5, 2])
})
