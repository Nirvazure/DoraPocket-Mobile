import { useRef } from 'react'
import { Pressable, ScrollView, type ScrollViewInstance, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { ArrowLeft, MessagesSquare } from 'lucide-react-native'
import type { Assistant } from './useAssistant'
import { s, ink, blue } from './theme'

export function Conversation({ assistant, close }: { assistant: Assistant; close: () => void }) {
  const ref = useRef<ScrollViewInstance>(null)
  const { answer, history } = assistant
  const items =
    answer && !answer.reply.done
      ? [
          ...history,
          {
            prompt: answer.turn.message,
            reply: answer.error || answer.reply.text || answer.reply.phase + '…',
          },
        ]
      : history
  return (
    <SafeAreaView style={[s.flex, { paddingHorizontal: 18 }]}>
      <View style={[s.row, { paddingVertical: 12 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="返回首页"
          style={s.circle}
          onPress={close}
        >
          <ArrowLeft size={22} color={ink} />
        </Pressable>
        <Text style={s.brandText}>本次对话</Text>
      </View>
      {items.length === 0 ? (
        <View style={[s.flex, { alignItems: 'center', justifyContent: 'center', gap: 12 }]}>
          <MessagesSquare size={36} color={blue} />
          <Text style={s.name}>还没有对话</Text>
          <Pressable onPress={close} style={s.pill}>
            <Text style={s.link}>和 Dora 聊聊</Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView
          ref={ref}
          onContentSizeChange={() => ref.current?.scrollToEnd({ animated: false })}
          contentContainerStyle={{ gap: 22, paddingVertical: 16 }}
        >
          {items.map((item, i) => (
            <View key={i} style={{ gap: 10 }}>
              <View
                style={{
                  alignSelf: 'flex-end',
                  backgroundColor: blue,
                  maxWidth: '86%',
                  paddingHorizontal: 15,
                  paddingVertical: 10,
                  borderRadius: 19,
                  borderBottomRightRadius: 4,
                }}
              >
                <Text selectable style={[s.body, { color: 'white' }]}>
                  {item.prompt}
                </Text>
              </View>
              <View
                style={[
                  s.glass,
                  {
                    alignSelf: 'flex-start',
                    maxWidth: '92%',
                    padding: 15,
                    borderBottomLeftRadius: 4,
                    gap: 4,
                  },
                ]}
              >
                <Text style={s.link}>Dora</Text>
                <Text selectable style={s.body}>
                  {item.reply}
                </Text>
              </View>
            </View>
          ))}
        </ScrollView>
      )}
    </SafeAreaView>
  )
}
