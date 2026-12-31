import { useState } from 'react'
import { postRecommendation } from './assistantApi'
import { Linking, View, Text, ScrollView, Pressable, ActivityIndicator } from 'react-native'
import { X, Volume2, Square, ArrowUpRight, ChevronRight } from 'lucide-react-native'
import type { Assistant } from './useAssistant'
import { info, search, standardTools, type Viewer } from '../catalog'
import { s, ink, blue } from './theme'
import { Mark, Save } from './ToolUI'
import { usePocket } from './pocket'
import type { Catalog } from './queries'
export function Results({
  assistant: a,
  show,
  catalog,
  door,
  busy,
}: {
  assistant: Assistant
  show: (v: Viewer) => void
  catalog: Catalog
  door: () => void
  busy: boolean
}) {
  const open = usePocket((st) => st.open)
  const answer = a.answer!
  const { turn, reply, tools, error, pending } = answer
  const [linkError, setLinkError] = useState('')
  const first = reply.externalFirst ? undefined : tools[0]
  const offset = first ? 1 : 0
  const fallback =
    !first && !reply.externalFirst && !pending && !reply.question
      ? search(
          standardTools(catalog.data ?? []),
          turn.skipClarify ? turn.anchorPrompt : turn.message,
        )
      : []
  const view = (index: number) =>
    show({ title: '推荐道具', list: tools, index, onAction: answer.actions.record })
  return (
    <View
      style={[
        s.glass,
        { marginHorizontal: 18, padding: 15, gap: 10, flex: 1, minHeight: 0, overflow: 'hidden' },
      ]}
    >
      <View style={s.row}>
        <Text style={[s.small, { flex: 1 }]} numberOfLines={1}>
          {turn.sessionTurn > 1 && !turn.skipClarify ? turn.message : turn.anchorPrompt}
        </Text>
        {pending ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="停止生成"
            onPress={a.interrupt}
            style={s.row}
            hitSlop={6}
          >
            <ActivityIndicator size="small" color={blue} />
            <Text style={s.link}>停止</Text>
          </Pressable>
        ) : (
          reply.done && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={a.speaking ? '停止播报' : '朗读回复'}
              hitSlop={7}
              disabled={!!a.record}
              onPress={a.speaking ? a.stopSpeech : a.replay}
            >
              {a.speaking ? (
                <Square color={blue} fill={blue} size={17} />
              ) : (
                <Volume2 color={blue} size={21} />
              )}
            </Pressable>
          )
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="结束本次对话"
          onPress={a.reset}
          hitSlop={7}
        >
          <X color={ink} size={21} />
        </Pressable>
      </View>
      {first && (
        <View style={s.row}>
          <Pressable style={[s.row, s.flex]} onPress={() => view(0)}>
            <Mark tool={first} size={42} />
            <View style={s.flex}>
              <Text style={s.name} numberOfLines={1}>
                {first.name}
              </Text>
              <Text style={s.small}>{info(first)}</Text>
            </View>
            <ChevronRight size={16} color={blue} />
          </Pressable>
          <Save tool={first} onSaved={() => answer.actions.record('saved', first.id)} />
        </View>
      )}
      <ScrollView
        style={[s.flex, { minHeight: 0 }]}
        key={turn.sessionTurn + turn.message}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: 11 }}
      >
        {reply.external.map((item, i) => (
          <View key={item.title + i}>
            <Text style={s.name}>
              {reply.externalFirst && i === 0 ? '首选 · ' : ''}
              {item.title}
            </Text>
            <Text style={s.small}>抽屉外建议 · {item.reason || '请自行核对网站信息'}</Text>
            {item.url && (
              <Pressable
                onPress={() => {
                  setLinkError('')
                  a.stopSpeech()
                  void Linking.openURL(item.url!).catch(() => setLinkError('网站暂时无法打开'))
                }}
              >
                <Text style={s.link} numberOfLines={1}>
                  访问 {new URL(item.url).hostname} ↗
                </Text>
              </Pressable>
            )}
          </View>
        ))}
        {!!linkError && <Text style={s.small}>{linkError}</Text>}
        <Text selectable style={s.body}>
          {reply.question || reply.text || (!error && reply.phase + '…')}
        </Text>
        {error && <Text style={s.small}>{error}</Text>}
        {reply.sessionFailed && <Text style={s.small}>推荐记录未能同步，仍可继续使用</Text>}
        {error && (
          <Pressable onPress={a.retry}>
            <Text style={s.link}>重新生成</Text>
          </Pressable>
        )}
        {reply.done && !!reply.question && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
            {reply.choices.map((choice) => (
              <Pressable style={s.pill} key={choice} onPress={() => a.send(choice, answer.voice)}>
                <Text style={s.link}>{choice}</Text>
              </Pressable>
            ))}
            <Pressable style={s.pill} onPress={() => a.send('跳过', answer.voice, true)}>
              <Text style={s.small}>跳过，直接推荐</Text>
            </Pressable>
          </View>
        )}
        {tools.length > offset && (
          <Pressable onPress={() => view(offset)}>
            <Text style={s.link}>查看另外 {tools.length - offset} 件道具</Text>
          </Pressable>
        )}
        {reply.sessionId && (
          <Evaluation
            key={reply.sessionId}
            session={reply.sessionId}
            tool={reply.externalFirst ? null : (reply.ids[0] ?? null)}
          />
        )}
        {!first && !reply.externalFirst && !reply.question && !pending && (
          <View style={s.row}>
            {fallback.length > 0 && (
              <Pressable onPress={() => show({ title: '目录搜索', list: fallback, index: 0 })}>
                <Text style={s.link}>查看关键词匹配</Text>
              </Pressable>
            )}
            <Pressable disabled={busy} onPress={door}>
              <Text style={s.link}>{busy ? '开门中…' : '打开任意门'}</Text>
            </Pressable>
          </View>
        )}
      </ScrollView>
      {first && (
        <Pressable
          style={[s.primary, { flex: 0, minHeight: 44 }]}
          onPress={async () => {
            a.stopSpeech()
            if (await open(first)) answer.actions.record('opened', first.id)
          }}
        >
          <Text style={s.white}>立即使用</Text>
          <ArrowUpRight color="white" size={18} />
        </Pressable>
      )}
    </View>
  )
}

const votes = [
  {
    label: '有用',
    outcome: 'helpful',
    helpful: true,
    tried: true,
    rating: 5,
    tags: ['matched_task', 'fast_to_start'],
  },
  {
    label: '不太对',
    outcome: 'not_helpful',
    helpful: false,
    tried: false,
    rating: 2,
    tags: ['not_enough_context'],
  },
  { label: '我试过了', outcome: 'tried', helpful: null, tried: true, tags: ['fast_to_start'] },
]
function Evaluation({ session, tool }: { session: string; tool: string | null }) {
  const [status, setStatus] = useState('')
  const [choice, setChoice] = useState('')
  async function submit({ label, ...data }: (typeof votes)[number]) {
    setStatus('提交中…')
    try {
      await postRecommendation('evaluation', {
        recommendationSessionId: session,
        selectedToolId: tool,
        ...data,
      })
      setStatus('已记录')
      setChoice(label)
    } catch {
      setStatus('提交失败，请重试')
    }
  }
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.small}>这次推荐准吗？ {status}</Text>
      <View style={[s.row, { flexWrap: 'wrap' }]}>
        {votes.map((v) => (
          <Pressable
            key={v.label}
            disabled={status === '提交中…'}
            onPress={() => void submit(v)}
            style={[s.pill, v.label === choice && s.selected]}
          >
            <Text style={s.link}>{v.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  )
}
