import { Pressable, Text, View, ScrollView, Switch } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { RecommendationSettings } from './RecommendationSettings'
import { AccountCard } from './AccountCard'
import { ArrowLeft, Check } from 'lucide-react-native'
import { usePocket } from './pocket'
import { s, ink, blue } from './theme'
export function Profile({ close }: { close: () => void }) {
  const { pocket, save, owner } = usePocket()
  const { voice } = pocket
  return (
    <SafeAreaView style={{ flex: 1, paddingHorizontal: 20 }}>
      <View style={[s.row, { marginVertical: 18 }]}>
        <Pressable accessibilityLabel="返回" style={s.circle} onPress={close}>
          <ArrowLeft color={ink} />
        </Pressable>
        <Text style={s.title}>个人中心</Text>
      </View>
      <ScrollView contentContainerStyle={{ gap: 16 }}>
        <AccountCard key={owner ?? 'guest'} />
        <RecommendationSettings key={owner ?? 'guest'} />
        <View style={[s.glass, { padding: 20, gap: 16 }]}>
          <Text style={s.name}>默认输入方式</Text>
          {['语音输入', '文字输入'].map((name, i) => (
            <Pressable style={s.row} key={name} onPress={() => save({ ...pocket, voice: i === 0 })}>
              <Text style={[s.body, { flex: 1 }]}>{name}</Text>
              {voice === (i === 0) && <Check color={blue} />}
            </Pressable>
          ))}
        </View>
        <View style={[s.glass, { padding: 20, gap: 15 }]}>
          <View style={s.row}>
            <Text style={[s.name, s.flex]}>语音提问后朗读回复</Text>
            <Switch
              accessibilityLabel="语音提问后朗读回复"
              value={pocket.autoSpeak}
              onValueChange={(autoSpeak) => save({ ...pocket, autoSpeak })}
            />
          </View>
          <View style={s.row}>
            <Text style={[s.name, s.flex]}>使用阿里云语音</Text>
            <Switch
              accessibilityLabel="使用阿里云语音"
              value={pocket.cloud}
              onValueChange={(cloud) => save({ ...pocket, cloud })}
            />
          </View>
          <Text style={s.small}>
            {pocket.cloud
              ? '按住时向阿里云发送音频，播报失败时使用系统语音。服务需有效额度。'
              : '由设备或浏览器提供语音服务，可能联网处理。语音和文字提问都会发送给 AI。'}
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  )
}
