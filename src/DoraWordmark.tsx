import { Text, View } from 'react-native'
import Svg, { G, Path, Circle } from 'react-native-svg'
import { s, ink, blue } from './theme'

export function DoraWordmark({ compact }: { compact: boolean }) {
  return (
    <View style={{ flex: 1, minWidth: 0, alignItems: 'flex-start' }}>
      <View
        accessible
        accessibilityRole="header"
        accessibilityLabel="DoraPocket"
        style={{ width: '100%', maxWidth: 143, height: 25 }}
      >
        <Svg width="100%" height="100%" viewBox="0 0 191 31" preserveAspectRatio="xMinYMid meet">
          <G fill="none" strokeWidth={4.4} strokeLinecap="round" strokeLinejoin="round">
            <G stroke={ink}>
              <Path d="M3 5H9.5C23 5 23 26 9.5 26H3Z" />
              <Circle cx={32} cy={18.5} r={7.5} />
              <Path d="M46 11.5V26 M46 18.5Q47 11 54 11" />
              <Circle cx={65} cy={18.5} r={7.5} />
              <Path d="M72.5 11.5V26" />
            </G>
            <G stroke={blue}>
              <Path d="M81 26V5H89C98.5 5 98.5 18 89 18H81" />
              <Circle cx={107} cy={18.5} r={7.5} />
              <Path d="M132 13Q130 11 127 11C117 11 117 26 127 26Q130 26 132 24" />
              <Path d="M138.5 4V26 M150 11.5L139 20 M144 16.5L151 26" />
              <Path d="M156 18H170C170 8 156 8.5 156 18.5C156 26 164 28 169 24" />
              <Path d="M180 6V21Q180 27 187 25.5 M175.5 11.5H187" />
            </G>
          </G>
        </Svg>
      </View>
      {!compact && (
        <Text numberOfLines={1} adjustsFontSizeToFit style={s.subtitle}>
          你的随身百宝袋
        </Text>
      )}
    </View>
  )
}
