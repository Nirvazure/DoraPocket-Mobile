import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  readDialogue,
  nextTurn,
  cleanText,
  createTurnActions,
  orderTools,
} from '../src/dialogue.ts'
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

test('meta 立即给出首选且 done 后仍接收会话，保留首次推荐操作', async () => {
  const sent = []
  const actions = createTurnActions((v) => sent.push(v))
  const result = await read(
    [
      {
        type: 'meta',
        selected_tool: { toolId: 'b' },
        ui_payload: { candidates: [{ toolId: 'a' }, { toolId: 'b' }] },
      },
      { type: 'done', text: '先用 b' },
      { type: 'recommendation_session', recommendationSessionId: 'session' },
    ],
    (reply) => {
      if (!reply.done) {
        assert.equal(reply.ids[0], 'b')
        actions.record('opened', 'a')
        actions.record('opened', 'b')
      }
      if (reply.sessionId) actions.resolve(reply.sessionId)
    },
  )
  actions.record('saved', 'b')
  assert.equal(result.sessionId, 'session')
  assert.deepEqual(sent, [
    { action: 'opened', toolId: 'b', recommendationSessionId: 'session' },
    { action: 'saved', toolId: 'b', recommendationSessionId: 'session' },
  ])
  assert.deepEqual(orderTools(['b', 'a'], new Map([['a', { id: 'a', platform: 'mobile' }]])), [])
})
test('混合推荐保留库外首选，不把库内备选标为首选', async () => {
  const result = await read([
    {
      type: 'done',
      text: '库外首选',
      selected_tool: null,
      ui_payload: {
        candidates: [
          { candidateType: 'external_suggestion', title: '库外', url: 'https://example.org' },
          { candidateType: 'tool', toolId: 'a' },
        ],
      },
    },
  ])
  assert.equal(result.externalFirst, true)
  assert.equal(result.external[0].title, '库外')
  assert.deepEqual(result.ids, ['a'])
})
test('推荐阶段失败展示对应提示，记录保存失败保留回复', async () => {
  await assert.rejects(
    read([{ type: 'progress', stage: 'ranking' }, { type: 'error' }]),
    /适配评估/,
  )
  const result = await read([{ type: 'done', text: '回答' }, { type: 'error' }])
  assert.equal(result.text, '回答')
  assert.equal(result.sessionFailed, true)
})

test('首选不满足条件时不自动替换，外部建议不接受自定义协议', async () => {
  const result = await read([
    {
      type: 'done',
      text: '本次建议',
      selected_tool: { toolId: 'a' },
      ui_payload: {
        candidates: [
          { toolId: 'a', matchAssessment: { requiredConstraintsSatisfied: false } },
          { toolId: 'b' },
          { candidateType: 'external_suggestion', title: '外部', url: 'custom://demo' },
        ],
      },
    },
  ])
  assert.deepEqual(result.ids, [])
  assert.equal(result.external[0].url, undefined)
})
