import { useEffect, useMemo, useState } from 'react'
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native'
import { DoorOpen, Search, X } from 'lucide-react-native'
import { COLLECTION_CATEGORIES, category, info, summary, type Viewer } from '../catalog'
import { usePocket } from './pocket'
import { type Catalog, useSearch } from './queries'
import { s, blue, muted } from './theme'
import { Mark, Save } from './ToolUI'

export function Library({
  pocket,
  catalog,
  show,
  door,
  busy,
  visible,
}: {
  pocket: boolean
  catalog: Catalog
  show: (v: Viewer) => void
  door: () => void
  busy: boolean
  visible: boolean
}) {
  const { saved, recent } = usePocket((state) => state.pocket)
  const owner = usePocket((st) => st.owner)
  const legacy = usePocket((st) => st.legacy)
  const syncing = usePocket((st) => st.syncing)
  const issue = usePocket((st) => st.issue)
  const damaged = usePocket((state) => state.damaged)
  const { isError, refetch } = catalog
  useEffect(() => {
    if (visible && !pocket && isError) void refetch({ cancelRefetch: false })
  }, [visible, pocket, refetch])
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('全部')
  const source = useMemo(() => {
    if (!pocket) return catalog.data ?? []
    if (filter !== '最近使用') return saved
    const byId = new Map(saved.map((t) => [t.id, t]))
    return recent.flatMap((id) => byId.get(id) ?? [])
  }, [pocket, filter, saved, recent, catalog.data])
  const {
    list: found,
    pending,
    failed,
    retry,
  } = useSearch(query, source, !pocket && visible && !catalog.isError)
  const list =
    filter === '全部' || filter === '最近使用' ? found : found.filter((t) => category(t) === filter)
  const loading = !pocket && catalog.isPending && !catalog.data
  const empty = pocket && !saved.length
  const categories = Object.values(COLLECTION_CATEGORIES).filter(
    (name) => !pocket || name === filter || saved.some((tool) => category(tool) === name),
  )
  const view = (index: number) => show({ title: pocket ? '我的口袋' : '大家的抽屉', list, index })
  return (
    <View style={{ flex: 1, paddingHorizontal: 18 }}>
      <View style={[s.glass, s.row, { paddingHorizontal: 15, marginTop: 10 }]}>
        <Search size={19} color={muted} />
        <TextInput
          style={s.input}
          placeholderTextColor={muted}
          placeholder={pocket ? '搜索我的道具' : '搜索道具或用途'}
          value={query}
          onChangeText={setQuery}
        />
        {!!query && (
          <Pressable accessibilityLabel="清除搜索" onPress={() => setQuery('')} hitSlop={10}>
            <X size={18} color={muted} />
          </Pressable>
        )}
      </View>
      <View>
        <ScrollView
          horizontal
          keyboardShouldPersistTaps="handled"
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, paddingVertical: 15 }}
        >
          {['全部', ...(pocket ? ['最近使用'] : []), ...categories].map((tag) => (
            <Pressable
              key={tag}
              onPress={() => setFilter(tag)}
              style={[s.pill, filter === tag && { backgroundColor: blue }]}
            >
              <Text style={{ color: filter === tag ? 'white' : muted, fontWeight: '600' }}>
                {tag}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      {!pocket && (catalog.isError || failed) && (
        <Pressable
          onPress={() => void (catalog.isError ? catalog.refetch() : retry())}
          style={{ paddingBottom: 12 }}
        >
          <Text style={s.note}>
            {catalog.isRefetching
              ? '正在更新目录…'
              : catalog.isError
                ? (catalog.error?.message || '更新失败') + '，显示本机目录 · 点此重试'
                : '在线搜索失败，已使用本地匹配 · 点此重试'}
          </Text>
        </Pressable>
      )}
      {pending && <ActivityIndicator size="small" color={blue} />}
      {pocket && !!owner && !!issue && (
        <Pressable onPress={() => void usePocket.getState().refresh()}>
          <Text style={s.note}>{issue} · 重试</Text>
        </Pressable>
      )}
      {pocket && legacy && (
        <Text style={[s.note, { paddingBottom: 8 }]}>
          当前仅同步公开收藏，私人收藏和移除请在 Web 端管理
        </Text>
      )}
      {damaged && pocket && <Text style={s.note}>收藏文件暂时无法读取，已保留原文件</Text>}
      <FlatList
        style={s.flex}
        data={list}
        keyExtractor={(t) => t.id}
        numColumns={pocket ? 2 : 1}
        columnWrapperStyle={pocket ? { justifyContent: 'space-between' } : undefined}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        initialNumToRender={8}
        windowSize={5}
        refreshing={catalog.isRefetching || (pocket && syncing)}
        onRefresh={() => {
          void catalog.refetch()
          if (pocket && owner) void usePocket.getState().refresh()
        }}
        contentContainerStyle={{ gap: 13, paddingBottom: pocket ? 24 : 98 }}
        ListEmptyComponent={
          loading || (pocket && syncing) ? (
            <ActivityIndicator style={{ margin: 56 }} color={blue} />
          ) : pending ? undefined : (
            <View style={{ alignItems: 'center', gap: 16, paddingVertical: 48 }}>
              <Text style={s.body}>
                {empty
                  ? '去抽屉收下第一件道具吧'
                  : !pocket && !source.length
                    ? '暂时没有可用道具'
                    : filter === '最近使用'
                      ? '还没有打开过匹配的道具'
                      : '没找到匹配的道具'}
              </Text>
              <Pressable
                style={s.pill}
                disabled={busy}
                onPress={() => {
                  setFilter('全部')
                  setQuery('')
                  if (empty) door()
                  else if (!pocket && !source.length) void catalog.refetch()
                }}
              >
                <Text style={s.link}>
                  {empty ? '打开任意门' : !pocket && !source.length ? '重新加载' : '清除筛选'}
                </Text>
              </Pressable>
            </View>
          )
        }
        renderItem={({ item: t, index }) =>
          pocket ? (
            <Pressable style={[s.glass, s.tile]} onPress={() => view(index)}>
              <Mark tool={t} size={56} />
              <Text style={s.name} numberOfLines={1}>
                {t.name}
              </Text>
              <Text style={s.small}>{category(t)}</Text>
            </Pressable>
          ) : (
            <View style={[s.glass, { padding: 16, gap: 10 }]}>
              <View style={s.row}>
                <Pressable style={[s.row, s.flex]} onPress={() => view(index)}>
                  <Mark tool={t} />
                  <View style={s.flex}>
                    <Text style={s.name} numberOfLines={1}>
                      {t.name}
                    </Text>
                    <Text style={s.small} numberOfLines={1}>
                      {category(t)} · {info(t)}
                    </Text>
                  </View>
                </Pressable>
                <Save tool={t} />
              </View>
              <Pressable style={{ gap: 10 }} onPress={() => view(index)}>
                <Text numberOfLines={2} style={s.body}>
                  {summary(t)}
                </Text>
                {t.tags.length > 0 && (
                  <Text numberOfLines={1} style={[s.small, { color: blue }]}>
                    {t.tags
                      .slice(0, 3)
                      .map((x) => '#' + x)
                      .join('    ')}
                  </Text>
                )}
              </Pressable>
            </View>
          )
        }
      />
      {!pocket && (
        <Pressable
          onPress={door}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel="任意门"
          style={s.door}
        >
          {busy ? <ActivityIndicator color="white" /> : <DoorOpen size={25} color="white" />}
        </Pressable>
      )}
    </View>
  )
}
