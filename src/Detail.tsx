import { useState, useEffect } from 'react'
import { View, Text, Pressable, FlatList } from 'react-native'
import { Image } from 'expo-image'
import { ArrowLeft, ArrowUpRight, ChevronsUp } from 'lucide-react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { category, info, summary, type Viewer } from '../catalog'
import { Cover, Mark, Save } from './ToolUI'
import { MarketReview } from './MarketReview'
import { usePocket } from './pocket'
import { s, ink, muted, blue } from './theme'

export function Detail({
  viewer,
  close,
  onSeen,
}: {
  viewer: Viewer
  close: () => void
  onSeen: (url: string) => void
}) {
  const open = usePocket((st) => st.open)
  const [index, setIndex] = useState(viewer.index)
  const [height, setHeight] = useState(0)
  const tool = viewer.list[index]
  useEffect(() => {
    if (viewer.title === '任意门') onSeen(tool.url)
    const url = viewer.list[index + 1]?.iconUrl
    if (url) void Image.prefetch(url, 'memory-disk').catch(() => false)
  }, [index, viewer, tool.url, onSeen])
  return (
    <SafeAreaView style={{ flex: 1, paddingHorizontal: 18 }}>
      <View style={[s.row, { paddingVertical: 9 }]}>
        <Pressable style={s.circle} onPress={close} accessibilityLabel="返回">
          <ArrowLeft color={ink} />
        </Pressable>
        <Text style={[s.name, { flex: 1 }]}>{viewer.title}</Text>
        <Text style={s.small}>
          {index + 1} / {viewer.list.length}
        </Text>
      </View>
      <View
        style={{ flex: 1 }}
        onLayout={(e) => setHeight(Math.round(e.nativeEvent.layout.height))}
      >
        {height > 0 && (
          <FlatList
            key={height}
            data={viewer.list}
            pagingEnabled
            showsVerticalScrollIndicator={false}
            initialScrollIndex={index}
            keyExtractor={(item) => item.id}
            initialNumToRender={2}
            windowSize={3}
            maxToRenderPerBatch={3}
            scrollEventThrottle={60}
            getItemLayout={(_, i) => ({ length: height, offset: height * i, index: i })}
            onScroll={(e) =>
              setIndex(
                Math.min(
                  viewer.list.length - 1,
                  Math.max(0, Math.round(e.nativeEvent.contentOffset.y / height)),
                ),
              )
            }
            renderItem={({ item }) => (
              <View style={{ height, justifyContent: 'center', gap: height < 480 ? 9 : 18 }}>
                {height >= 490 ? <Cover tool={item} /> : <Mark tool={item} />}
                <Text numberOfLines={2} adjustsFontSizeToFit style={[s.title, { fontSize: 28 }]}>
                  {item.name}
                </Text>
                <Text style={s.name} numberOfLines={height < 490 ? 2 : 3}>
                  {summary(item)}
                </Text>
                <View style={[s.glass, { padding: 18, gap: 9 }]}>
                  <Text style={[s.small, { color: blue, fontWeight: '700' }]}>
                    {category(item)} · {info(item)}
                  </Text>
                  {item.tags.length > 0 && (
                    <Text style={s.body} numberOfLines={height < 490 ? 1 : 2}>
                      {item.tags.map((x) => '#' + x).join('  ')}
                    </Text>
                  )}
                  <Text numberOfLines={1} style={s.small}>
                    {item.url.split('/')[2]}
                  </Text>
                </View>
              </View>
            )}
          />
        )}
      </View>
      {viewer.list.length > 1 && (
        <View style={[s.row, { justifyContent: 'center' }]}>
          <ChevronsUp color={muted} size={15} />
          <Text style={s.small}>上下滑动切换道具</Text>
        </View>
      )}
      <View style={[s.row, { paddingVertical: 18 }]}>
        <Pressable
          style={s.primary}
          onPress={async () => {
            if (await open(tool)) viewer.onAction?.('opened', tool.id)
          }}
        >
          <Text style={s.white}>立即使用</Text>
          <ArrowUpRight color="white" size={18} />
        </Pressable>
        <MarketReview tool={tool} key={tool.id} />
        <Save tool={tool} onSaved={() => viewer.onAction?.('saved', tool.id)} />
      </View>
    </SafeAreaView>
  )
}
