import { View, Text, ScrollView, Pressable, ActivityIndicator } from 'react-native'
import { X, Volume2, Square, ArrowUpRight, ChevronRight } from 'lucide-react-native'
import type { Assistant } from './useAssistant'
import { info, search, type Viewer } from '../catalog'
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
  const first = tools[0]
  const fallback =
    !first && !pending && !reply.question
      ? search(catalog.data ?? [], turn.skipClarify ? turn.anchorPrompt : turn.message)
      : []
  const view = (index: number) => show({ title: '推荐道具', list: tools, index })
  return (
    <View
      style={[
        s.glass,
        { marginHorizontal: 18, padding: 15, gap: 10, maxHeight: '52%', flexShrink: 1 },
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
      <ScrollView
        key={turn.sessionTurn + turn.message}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: 11 }}
      >
        <Text selectable style={s.body}>
          {error || reply.question || reply.text || reply.phase + '…'}
        </Text>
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
            <Save tool={first} />
          </View>
        )}
        {tools.length > 1 && (
          <Pressable onPress={() => view(1)}>
            <Text style={s.link}>查看另外 {tools.length - 1} 件道具</Text>
          </Pressable>
        )}
        {!first && !reply.question && !pending && (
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
          onPress={() => {
            a.stopSpeech()
            void open(first)
          }}
        >
          <Text style={s.white}>立即使用</Text>
          <ArrowUpRight color="white" size={18} />
        </Pressable>
      )}
    </View>
  )
}
