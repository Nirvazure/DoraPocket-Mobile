import { useState, useMemo } from 'react'
import {
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native'
import { useQuery } from '@tanstack/react-query'
import {
  Bookmark,
  Globe,
  Monitor,
  GitBranch,
  Sparkles,
  BookOpen,
  Blocks,
  Palette,
  Store,
  Bot,
  Plus,
  Search,
  SlidersHorizontal,
  Folder,
  Ellipsis,
  X,
} from 'lucide-react-native'
import { COLLECTION_CATEGORIES, collectionCategory, toolSchema, type Viewer } from '../catalog'
import { mobileRequest } from './accountApi'
import { filterItems, sortNames, type LibraryItem } from './libraryModel'
import { LibraryEditor } from './LibraryEditor'
import { confirmRemoval, usePocket } from './pocket'
import { client } from './queries'
import { Mark } from './ToolUI'
import { s, blue, ink, muted } from './theme'
const label = (i: LibraryItem) => COLLECTION_CATEGORIES[collectionCategory(i)]
const icons: Record<string, typeof Bookmark> = {
  bookmark: Bookmark,
  globe: Globe,
  monitor: Monitor,
  'git-branch': GitBranch,
  sparkles: Sparkles,
  'book-open': BookOpen,
  blocks: Blocks,
  palette: Palette,
  store: Store,
  bot: Bot,
}
function asTool(i: LibraryItem) {
  return toolSchema.parse({
    ...i,
    id: i.toolId ?? i.id,
    url: i.available ? i.url : 'https://invalid.invalid',
    status: 'active',
  })
}
function Chip({ text, selected, press }: { text: string; selected?: boolean; press: () => void }) {
  return (
    <Pressable style={[s.pill, selected && { backgroundColor: blue }]} onPress={press}>
      <Text style={{ color: selected ? 'white' : ink, fontWeight: '600' }}>{text}</Text>
    </Pressable>
  )
}
type Panel = 'filters' | 'folders' | 'item' | 'move'
export function AccountLibrary({ show }: { show: (v: Viewer) => void }) {
  const {
    library: { folders, items },
    pocket,
    owner,
    changes,
    issue,
    damaged,
    syncing,
    mutating,
    refresh,
    execute,
    openItem,
  } = usePocket()
  const [query, setQuery] = useState('')
  const [folder, setFolder] = useState('')
  const [type, setType] = useState('')
  const [status, setStatus] = useState('')
  const [sort, setSort] = useState<string>(sortNames[0])
  const [panel, setPanel] = useState<Panel>()
  const [selected, setSelected] = useState<LibraryItem>()
  const [editing, setEditing] = useState<LibraryItem | null>()
  const [name, setName] = useState('')
  const [rename, setRename] = useState('')
  const [deleting, setDeleting] = useState('')
  const [error, setError] = useState('')
  const folderList = [{ name: '全部文件夹', id: '' }, { name: '未分类', id: 'none' }, ...folders]
  const active = folderList.find((f) => f.id === folder) ?? folderList[0]
  const list = useMemo(() => {
    const pending = new Set(changes.filter((c) => !c.save).map((c) => c.id))
    return filterItems(
      items.filter((i) => !i.toolId || !pending.has(i.toolId)),
      active.id,
      status,
      type,
      query,
      sort,
      label,
    )
  }, [items, changes, active.id, status, type, query, sort])
  const syncedIds = new Set(items.map((i) => i.toolId))
  const unsynced = pocket.saved.filter((t) => !syncedIds.has(t.id))
  const ids = list.map((i) => i.id)
  const [visible, setVisible] = useState<string[]>([])
  const batch = visible.length ? visible : ids.slice(0, 12)
  const { data: logos } = useQuery({
    queryKey: [
      'personal-icons',
      owner,
      batch.map((id) => [id, items.find((i) => i.id === id)?.updatedAt]),
    ],
    enabled: !!owner && batch.length > 0,
    retry: false,
    gcTime: 60000,
    queryFn: async ({ signal }) => {
      const r = await mobileRequest(
        '/api/me/library?view=icons&' + batch.map((id) => 'id=' + encodeURIComponent(id)).join('&'),
        { signal },
      )
      if (!r.ok) throw Error('图标加载失败')
      return (await r.json()) as Record<string, string | null>
    },
  })
  function menu(next?: Panel) {
    setError('')
    setPanel(next)
    setName('')
    setRename('')
    setDeleting('')
  }
  async function submit(command: Record<string, unknown>) {
    await execute(command)
    if (['publish', 'editPublic', 'unpublish', 'create'].includes(String(command.action))) {
      void client.invalidateQueries({ queryKey: ['catalog'] })
      void client.invalidateQueries({ queryKey: ['search'] })
    }
  }
  async function act(command: Record<string, unknown>, stay = false) {
    try {
      await submit(command)
      menu(stay ? 'folders' : undefined)
    } catch (e) {
      setError(e instanceof Error ? e.message : '操作失败，请重试')
    }
  }
  function inspect(i: LibraryItem) {
    setSelected({ ...i, originalLogo: logos?.[i.id] })
    menu('item')
  }
  function detail(i: LibraryItem) {
    if (!i.published || !i.toolId || !i.available || i.personalNote || i.personalRating) {
      inspect(i)
      return
    }
    const publicItems = list.filter((v) => v.published && v.toolId && v.available)
    show({
      title: '我的口袋',
      list: publicItems.map((v) => ({
        ...(pocket.saved.find((t) => t.id === v.toolId) ?? asTool(v)),
        name: v.name,
        url: v.url,
        description: v.description,
      })),
      index: publicItems.indexOf(i),
    })
  }
  const wrap = { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 8 }
  return (
    <View style={{ flex: 1, paddingHorizontal: 18 }}>
      <View style={[s.row, s.glass, { paddingHorizontal: 15 }]}>
        <Search size={18} color={muted} />
        <TextInput
          style={s.input}
          value={query}
          onChangeText={setQuery}
          placeholder="搜索名称、网址、备注"
          placeholderTextColor={muted}
        />
        {!!query && (
          <Pressable accessibilityLabel="清除搜索" onPress={() => setQuery('')}>
            <X size={18} color={muted} />
          </Pressable>
        )}
        <Pressable accessibilityLabel="筛选和排序" hitSlop={9} onPress={() => menu('filters')}>
          <SlidersHorizontal size={20} color={status || sort !== sortNames[0] ? blue : ink} />
        </Pressable>
      </View>
      <View style={[s.row, { paddingVertical: 12 }]}>
        <Pressable style={[s.row, s.flex]} onPress={() => menu('folders')}>
          <Folder size={18} color={blue} />
          <Text numberOfLines={1} style={[s.link, s.flex]}>
            {active.name} · {list.length}
          </Text>
        </Pressable>
        <Pressable
          style={[s.row, s.pill, { backgroundColor: blue }]}
          onPress={() => setEditing(null)}
        >
          <Plus color="white" size={17} />
          <Text style={s.white}>添加</Text>
        </Pressable>
      </View>
      <View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, paddingBottom: 12 }}
        >
          {['', ...Object.values(COLLECTION_CATEGORIES)].map((t) => (
            <Chip key={t} text={t || '全部'} selected={t === type} press={() => setType(t)} />
          ))}
        </ScrollView>
      </View>
      {(!!status || sort !== sortNames[0]) && (
        <Pressable onPress={() => menu('filters')}>
          <Text style={s.note}>
            {status === 'want' ? '想用' : status ? '在用' : '全部状态'} · {sort}
          </Text>
        </Pressable>
      )}
      {damaged && <Text style={s.note}>口袋缓存无法读取，已保留原文件</Text>}
      {!!issue && (
        <Pressable onPress={() => void refresh()}>
          <Text style={s.note}>{issue} · 重试</Text>
        </Pressable>
      )}
      <FlatList
        style={s.flex}
        data={list}
        keyExtractor={(i) => i.id}
        numColumns={2}
        onViewableItemsChanged={({ viewableItems }) =>
          setVisible(viewableItems.map((x) => x.item.id).slice(0, 12))
        }
        showsVerticalScrollIndicator={false}
        columnWrapperStyle={{ justifyContent: 'space-between' }}
        contentContainerStyle={{ gap: 13, paddingBottom: 24 }}
        refreshing={syncing}
        onRefresh={() => void refresh()}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          unsynced.length ? (
            <View>
              {unsynced.map((t) => (
                <Pressable key={t.id} onPress={() => void usePocket.getState().open(t)}>
                  <Text style={s.body}>{t.name} · 等待同步</Text>
                </Pressable>
              ))}
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          <Text style={[s.note, { paddingVertical: 42 }]}>
            {syncing
              ? '正在同步口袋…'
              : items.length
                ? '没有符合条件的收藏'
                : '添加网址，或去抽屉收下第一件道具'}
          </Text>
        }
        renderItem={({ item: i }) => {
          const logo = logos?.[i.id]
          const symbol = i.customIcon || (!logo && !i.iconUrl ? i.icon : null)
          const Icon = symbol && Object.hasOwn(icons, symbol) ? icons[symbol] : null
          const tool = asTool(i)
          return (
            <Pressable
              style={[s.glass, s.tile]}
              onPress={() => detail(i)}
              onLongPress={() => inspect(i)}
            >
              <Pressable
                style={{ position: 'absolute', right: 12, top: 10 }}
                hitSlop={8}
                accessibilityLabel={'管理' + i.name}
                onPress={() => inspect(i)}
              >
                <Ellipsis size={20} color={muted} />
              </Pressable>
              {Icon ? (
                <View style={[s.circle, s.selected]}>
                  <Icon color={blue} />
                </View>
              ) : (
                <Mark tool={{ ...tool, iconUrl: logo ?? tool.iconUrl }} />
              )}
              <Text style={s.name} numberOfLines={1}>
                {i.name}
              </Text>
              <Text style={s.small} numberOfLines={1}>
                {!i.available ? '已下架' : i.published ? label(i) : '仅自己可见'} ·{' '}
                {i.usageStatus === 'using' ? '在用' : '想用'}
              </Text>
              <Text style={s.note}>
                {i.personalRating ? '★ ' + i.personalRating + ' · ' : ''}打开 {i.useCount} 次
              </Text>
            </Pressable>
          )
        }}
      />
      {editing !== undefined && (
        <LibraryEditor
          item={editing}
          folders={folders}
          onClose={() => setEditing(undefined)}
          onSubmit={submit}
        />
      )}
      {panel && (
        <Modal transparent animationType="slide" onRequestClose={() => menu()}>
          <KeyboardAvoidingView
            style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: '#12354d55' }}
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          >
            <Pressable style={s.flex} onPress={() => menu()} accessibilityLabel="关闭" />
            <View
              style={{
                maxHeight: '85%',
                backgroundColor: '#edf6ff',
                borderTopLeftRadius: 28,
                borderTopRightRadius: 28,
                padding: 20,
                paddingBottom: 34,
                gap: 12,
              }}
            >
              <View style={s.row}>
                <Text numberOfLines={1} style={[s.name, s.flex]}>
                  {panel === 'filters'
                    ? '筛选和排序'
                    : panel === 'folders'
                      ? '文件夹'
                      : panel === 'move'
                        ? '移动到'
                        : selected?.name}
                </Text>
                <Pressable style={s.circle} onPress={() => menu()}>
                  <X color={ink} />
                </Pressable>
              </View>
              {!!error && <Text style={{ color: '#ae3524' }}>{error}</Text>}
              <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 14 }}>
                {panel === 'filters' && (
                  <>
                    <Text style={s.small}>使用状态</Text>
                    <View style={wrap}>
                      {['', 'want', 'using'].map((v, k) => (
                        <Chip
                          key={v}
                          text={['全部', '想用', '在用'][k]}
                          selected={v === status}
                          press={() => setStatus(v)}
                        />
                      ))}
                    </View>
                    <Text style={s.small}>排序方式</Text>
                    <View style={wrap}>
                      {sortNames.map((v) => (
                        <Chip key={v} text={v} selected={sort === v} press={() => setSort(v)} />
                      ))}
                    </View>
                    <Chip text="完成" selected press={() => menu()} />
                  </>
                )}
                {panel === 'folders' && (
                  <>
                    <View style={s.row}>
                      <TextInput
                        style={[s.input, s.glass, { paddingHorizontal: 14 }]}
                        maxLength={60}
                        value={name}
                        onChangeText={setName}
                        placeholder={rename ? '新名称' : '新文件夹名称'}
                        placeholderTextColor={muted}
                      />
                      <Chip
                        selected
                        text={rename ? '保存' : '新建'}
                        press={() => {
                          if (name.trim())
                            void act(
                              rename
                                ? { action: 'renameFolder', id: rename, name }
                                : { action: 'createFolder', name },
                              true,
                            )
                        }}
                      />
                    </View>
                    {folderList.map((f) => (
                      <View key={f.id} style={{ gap: 8 }}>
                        <View style={s.row}>
                          <Pressable
                            style={s.flex}
                            onPress={() => {
                              setFolder(f.id)
                              menu()
                            }}
                          >
                            <Text style={f.id === active.id ? s.link : s.body}>
                              {f.name} ·{' '}
                              {items.filter((i) => !f.id || (i.folderId ?? 'none') === f.id).length}
                            </Text>
                          </Pressable>
                          {f.id && f.id !== 'none' ? (
                            <>
                              <Chip
                                text="改名"
                                press={() => {
                                  setRename(f.id)
                                  setName(f.name)
                                  setDeleting('')
                                }}
                              />
                              <Chip text="删除" press={() => setDeleting(f.id)} />
                            </>
                          ) : null}
                        </View>
                        {!!deleting && deleting === f.id && (
                          <Chip
                            text="确认删除文件夹，保留全部收藏"
                            press={() => void act({ action: 'deleteFolder', id: f.id }, true)}
                          />
                        )}
                      </View>
                    ))}
                  </>
                )}
                {panel === 'move' &&
                  selected &&
                  folderList.slice(1).map((f) => (
                    <Chip
                      key={f.id}
                      text={f.name}
                      selected={(selected.folderId ?? 'none') === f.id}
                      press={() =>
                        void act({
                          action: 'update',
                          id: selected.id,
                          updatedAt: selected.updatedAt,
                          patch: { folderId: f.id === 'none' ? null : f.id },
                        })
                      }
                    />
                  ))}
                {panel === 'item' && selected && (
                  <>
                    <Text style={s.small}>
                      {[
                        label(selected),
                        folders.find((f) => f.id === selected.folderId)?.name ?? '未分类',
                        selected.published
                          ? selected.owned
                            ? '我已公开'
                            : '公开工具'
                          : selected.available
                            ? '仅自己可见'
                            : '已下架',
                      ].join(' · ')}
                    </Text>
                    {!!selected.url && (
                      <Text selectable style={s.small}>
                        {selected.url}
                      </Text>
                    )}
                    {!!selected.description && <Text style={s.body}>{selected.description}</Text>}
                    {!!selected.personalNote && (
                      <Text style={s.body}>备注　{selected.personalNote}</Text>
                    )}
                    <Text style={s.small}>
                      {selected.lastUsedAt
                        ? '上次打开 ' + new Date(selected.lastUsedAt).toLocaleString()
                        : '还没有打开过'}
                    </Text>
                    <View style={wrap}>
                      {selected.available && (
                        <Chip text="立即使用" selected press={() => void openItem(selected)} />
                      )}
                      <Chip
                        text={selected.owned ? '编辑与公开设置' : '编辑收藏'}
                        press={() => {
                          menu()
                          setEditing(selected)
                        }}
                      />
                      <Chip text="移动到" press={() => menu('move')} />
                      {selected.owned && selected.published ? (
                        <Text style={s.small}>取消公开后才能移除</Text>
                      ) : (
                        <Chip
                          text="移出口袋"
                          press={() => {
                            if (selected.toolId && selected.published) {
                              const tool = pocket.saved.find((t) => t.id === selected.toolId)
                              if (tool) {
                                if (
                                  !items.some(
                                    (i) =>
                                      i.id === selected.id && i.updatedAt === selected.updatedAt,
                                  )
                                ) {
                                  setError('收藏已发生变化，请重新打开再确认')
                                  return
                                }
                                menu()
                                usePocket.getState().toggle(tool)
                                return
                              }
                            }
                            confirmRemoval(
                              selected,
                              () =>
                                void act({
                                  action: 'delete',
                                  id: selected.id,
                                  updatedAt: selected.updatedAt,
                                }),
                            )
                          }}
                        />
                      )}
                    </View>
                  </>
                )}
                {mutating && <Text style={s.note}>正在保存…</Text>}
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </Modal>
      )}
    </View>
  )
}
