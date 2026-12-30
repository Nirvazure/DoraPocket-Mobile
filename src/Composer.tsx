import { useRef, useState } from 'react'
import { Keyboard, View, Text, Pressable, TextInput } from 'react-native'
import { ArrowUp, Keyboard as Keys, Mic } from 'lucide-react-native'
import { s, blue, muted, ink } from './theme'
import type { Assistant } from './useAssistant'
export function Composer({ voice, assistant: a }: { voice: boolean; assistant: Assistant }) {
  const [typing, setTyping] = useState(!voice)
  const [draft, setDraft] = useState('')
  const [cancel, setCancel] = useState(false)
  const start = useRef<number | null>(null)
  const submit = () => {
    if (draft.trim()) {
      a.send(draft)
      setDraft('')
    }
  }
  const disabled = !!a.answer?.pending || !!a.record?.finishing
  const recording = a.record
  return (
    <View style={{ marginHorizontal: 18, marginVertical: 10, gap: 7 }}>
      {a.notice !== '' && <Text style={[s.note, { color: '#a13d50' }]}>{a.notice}</Text>}
      {recording && (
        <View style={{ gap: 6 }}>
          <View style={[s.row, { gap: 3, justifyContent: 'center', height: 22 }]}>
            {[0.4, 0.7, 1, 0.65, 0.35, 0.7, 1, 0.45, 0.8, 0.6, 0.35].map((n, i) => (
              <View
                key={i}
                style={{
                  backgroundColor: cancel ? '#b34c5c' : blue,
                  width: 3,
                  height: 4 + 18 * n * recording.level,
                  borderRadius: 2,
                }}
              />
            ))}
          </View>
          <Text numberOfLines={2} style={s.note}>
            {recording.finishing
              ? '正在确认最后一句…'
              : cancel
                ? '松开取消'
                : recording.text || '松开发送 · 上滑取消'}
          </Text>
        </View>
      )}
      <View style={[s.glass, s.row, { padding: 7, borderRadius: 34 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={typing ? '切换语音' : '切换文字'}
          disabled={!!recording}
          style={s.circle}
          onPress={() => {
            a.stopSpeech()
            if (typing) Keyboard.dismiss()
            setTyping(!typing)
          }}
        >
          {typing ? <Mic color={ink} /> : <Keys color={ink} />}
        </Pressable>
        {typing ? (
          <>
            <TextInput
              autoFocus
              submitBehavior="submit"
              value={draft}
              onChangeText={setDraft}
              style={s.input}
              placeholder={a.answer?.reply.question ? '补充你的需求…' : '例如，帮我合并 PDF'}
              placeholderTextColor={muted}
              onSubmitEditing={() => {
                if (!disabled) submit()
              }}
              returnKeyType="send"
              maxLength={500}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="发送"
              disabled={disabled || !draft.trim()}
              onPress={submit}
              style={[s.circle, { backgroundColor: draft.trim() && !disabled ? blue : '#bdcfdf' }]}
            >
              <ArrowUp color="white" />
            </Pressable>
          </>
        ) : (
          <View
            accessible
            accessibilityRole="button"
            accessibilityLabel="按住说话"
            style={[
              s.primary,
              {
                backgroundColor: disabled
                  ? '#769ab1'
                  : recording
                    ? cancel
                      ? '#b34c5c'
                      : '#006799'
                    : blue,
              },
            ]}
            onStartShouldSetResponder={() => !disabled}
            onResponderGrant={(e) => {
              start.current = e.nativeEvent.pageY
              setCancel(false)
              a.start()
            }}
            onResponderMove={(e) => {
              if (start.current !== null) setCancel(start.current - e.nativeEvent.pageY > 54)
            }}
            onResponderTerminate={() => {
              start.current = null
              a.cancelRecording()
            }}
            onResponderRelease={(e) => {
              const y = start.current
              start.current = null
              if (y === null || y - e.nativeEvent.pageY > 54) a.cancelRecording()
              else a.release()
            }}
          >
            <Mic size={20} color="white" />
            <Text style={s.white}>
              {a.answer?.pending
                ? '正在思考…'
                : recording?.finishing
                  ? '正在识别…'
                  : recording
                    ? cancel
                      ? '松开取消'
                      : '松开发送'
                    : '按住说话'}
            </Text>
          </View>
        )}
      </View>
    </View>
  )
}
