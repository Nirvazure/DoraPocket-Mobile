import { useState } from 'react'
import { Text, View, Pressable } from 'react-native'
import { Image } from 'expo-image'
import { Bookmark } from 'lucide-react-native'
import { LinearGradient } from 'expo-linear-gradient'
import { type Tool } from '../catalog'
import { s, blue } from './theme'
import { usePocket } from './pocket'
const colors = ['#007fbf', '#ad4979', '#6251a7', '#14796c', '#a35134']
function accent(tool: Tool) {
  return colors[tool.id.charCodeAt(tool.id.length - 1) % colors.length]
}
export function Mark({ tool, size = 48 }: { tool: Tool; size?: number }) {
  const [broken, setBroken] = useState<string | null>(null)
  const url = tool.iconUrl
  const show = !!url && broken !== url
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.28,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: show ? 'white' : accent(tool),
        overflow: 'hidden',
      }}
    >
      {show ? (
        <Image
          source={{ uri: url }}
          style={{ width: size * 0.82, height: size * 0.82 }}
          contentFit="contain"
          cachePolicy="memory-disk"
          recyclingKey={url}
          onError={() => setBroken(url)}
        />
      ) : (
        <Text style={{ color: 'white', fontWeight: '800', fontSize: size * 0.46 }}>
          {tool.name[0].toUpperCase()}
        </Text>
      )}
    </View>
  )
}
export function Save({ tool, onSaved }: { tool: Tool; onSaved?: () => void }) {
  const selected = usePocket((st) => st.pocket.saved.some((t) => t.id === tool.id))
  const toggle = usePocket((st) => st.toggle)
  return (
    <Pressable
      accessibilityRole="button"
      style={s.circle}
      accessibilityLabel={selected ? '移出口袋' : '收进口袋'}
      onPress={() => {
        if (toggle(tool)) onSaved?.()
      }}
    >
      <Bookmark size={21} color={blue} fill={selected ? blue : 'transparent'} />
    </Pressable>
  )
}
export function Cover({ tool }: { tool: Tool }) {
  return (
    <LinearGradient colors={['#ffffff', accent(tool) + '22']} style={s.cover}>
      {[142, 204, 268].map((n) => (
        <View
          key={n}
          style={{
            position: 'absolute',
            width: n,
            height: n,
            borderRadius: n / 2,
            borderWidth: 1,
            borderColor: accent(tool) + '24',
          }}
        />
      ))}
      <View style={[s.mock, { transform: [{ rotate: '-10deg' }], left: '7%' }]}>
        {[1, 2, 3].map((n) => (
          <View
            key={n}
            style={{
              height: 6,
              borderRadius: 5,
              backgroundColor: accent(tool) + '45',
              width: 56 - n * 7,
            }}
          />
        ))}
      </View>
      <View
        style={[s.mock, { transform: [{ rotate: '10deg' }], right: '7%', flexDirection: 'row' }]}
      >
        {['#ffc868', accent(tool), '#79d9cc'].map((c) => (
          <View key={c} style={{ height: 44, width: 11, backgroundColor: c, borderRadius: 4 }} />
        ))}
      </View>
      <Mark tool={tool} size={88} />
    </LinearGradient>
  )
}
