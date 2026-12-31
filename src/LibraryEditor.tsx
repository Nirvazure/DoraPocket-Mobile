import { useEffect, useRef, useState } from 'react'
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Image } from 'expo-image'
import { X } from 'lucide-react-native'
import { z } from 'zod'
import { COLLECTION_CATEGORIES, collectionCategory, toolSchema } from '../catalog'
import { mobileRequest } from './accountApi'
import type { LibraryItem } from './libraryModel'
import {
  buildCommand,
  fillPreview,
  initialDraft,
  previewUrl,
  requiresPrivateSave,
  type Draft,
  type EditorMode,
} from './libraryDraft'
import { blue, ink, muted, s } from './theme'

const metadata = z.object({
  title: z.string().max(120),
  description: z.string().max(2000),
  icons: z
    .array(
      z
        .string()
        .max(32023)
        .regex(/^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/),
    )
    .max(3),
})
const presets = {
  bookmark: '收藏',
  globe: '网站',
  monitor: '软件',
  'git-branch': '代码',
  sparkles: '技能',
  'book-open': '文档',
  blocks: '组件',
  palette: '设计',
  store: '市场',
  bot: '智能体',
}
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#eff9ff' },
  card: { padding: 16, gap: 12 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  field: {
    backgroundColor: '#f0f6fa',
    borderRadius: 14,
    color: ink,
    fontSize: 16,
    paddingHorizontal: 12,
    paddingVertical: 12,
    minHeight: 46,
  },
  footer: { paddingHorizontal: 18, paddingVertical: 10, gap: 8 },
  warning: { color: '#96520b', lineHeight: 21, fontSize: 14 },
  logo: { width: 32, height: 32 },
})

function Choices({
  title,
  options,
  value,
  change,
}: {
  title: string
  options: Record<string, string>
  value: string
  change: (next: string) => void
}) {
  return (
    <View style={{ gap: 7 }}>
      <Text style={s.body}>{title}</Text>
      <View style={styles.wrap}>
        {Object.entries(options).map(([id, label]) => (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: id === value }}
            key={id}
            onPress={() => change(id)}
            style={[
              s.pill,
              { backgroundColor: '#f0f6fa', maxWidth: '100%' },
              id === value && s.selected,
            ]}
          >
            <Text style={id === value ? s.link : s.body}>{label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  )
}

type Props = {
  item: LibraryItem | null
  folders: { id: string; name: string }[]
  onClose: () => void
  onSubmit: (command: Record<string, unknown>) => Promise<void>
}

export function LibraryEditor({ item: selected, folders, onClose, onSubmit }: Props) {
  // A background refresh must not silently advance the edit version.
  const [item] = useState(selected)
  const [mode, setMode] = useState<EditorMode>('personal')
  const [draft, setDraft] = useState(() => initialDraft(item))
  const [pending, setPending] = useState(false)
  const [discard, setDiscard] = useState(false)
  const [error, setError] = useState('')
  const [icons, setIcons] = useState<string[]>([])
  const [hint, setHint] = useState('')
  const manual = useRef(new Set<keyof Draft>())
  const submitting = useRef(false)
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null)
  const personal = mode === 'personal'
  const locked = requiresPrivateSave(draft.url)
  const preview = item ? '' : previewUrl(draft.url)
  const logo = item?.toolId
    ? toolSchema.shape.iconUrl.parse(item.publicInfo?.iconUrl ?? item.iconUrl)
    : !item?.customIcon && item?.originalLogo
  const title = {
    personal: item ? '编辑收藏' : '添加收藏',
    publish: '公开到抽屉',
    editPublic: '编辑公开资料',
    unpublish: '设为仅自己可见',
  }[mode]
  const action = {
    personal: item
      ? '保存收藏'
      : locked || draft.privateOnly
        ? '仅自己可见 · 收藏'
        : '收藏并公开新工具',
    publish: '确认公开',
    editPublic: '更新公开资料',
    unpublish: '确认仅自己可见',
  }[mode]

  useEffect(() => {
    if (!preview) return
    const controller = new AbortController()
    const { signal } = controller
    const deadline = setTimeout(() => {
      controller.abort()
      setHint('网站识别超时，仍可手动填写并保存。')
    }, 15000)
    const timer = setTimeout(async () => {
      try {
        const res = await mobileRequest('/api/site-metadata', {
          method: 'POST',
          signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: preview }),
        })
        if (!res.ok) throw Error()
        const data = metadata.parse(await res.json())
        if (signal.aborted) return
        const edited = new Set(manual.current)
        setDraft((current) =>
          previewUrl(current.url) === preview ? fillPreview(current, edited, data) : current,
        )
        setIcons(data.icons)
        setHint(
          data.title || data.icons.length
            ? '已识别网站信息，可自行调整。'
            : '未识别网站信息，请手动填写。',
        )
      } catch {
        if (!signal.aborted) setHint('暂时无法识别，仍可手动填写并保存。')
      } finally {
        clearTimeout(deadline)
      }
    }, 600)
    return () => {
      clearTimeout(deadline)
      clearTimeout(timer)
      controller.abort()
    }
  }, [preview])

  function edit<K extends keyof Draft>(key: K, value: Draft[K]) {
    manual.current.add(key)
    setError('')
    setDraft((current) => ({ ...current, [key]: value }))
  }

  function changeUrl(url: string) {
    if (item || (previewUrl(url) === preview && !!preview)) return edit('url', url)
    manual.current.add('url')
    if (!draft.icon) manual.current.delete('icon')
    setIcons([])
    setHint('')
    setError('')
    setDraft(fillPreview({ ...draft, url, iconDataUrl: undefined }, manual.current))
  }

  function field(
    key: 'name' | 'url' | 'tags' | 'description' | 'personalNote',
    label: string,
    placeholder = '',
  ) {
    const multiline = key === 'description' || key === 'personalNote'
    return (
      <View style={{ gap: 5 }}>
        <Text style={s.body}>{label}</Text>
        <TextInput
          accessibilityLabel={label}
          placeholder={placeholder}
          placeholderTextColor={muted}
          value={draft[key]}
          onChangeText={(value) => (key === 'url' ? changeUrl(value) : edit(key, value))}
          multiline={multiline}
          keyboardType={key === 'url' ? 'url' : 'default'}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={key === 'url' ? 4096 : key === 'name' ? 120 : 2000}
          style={[styles.field, multiline && { minHeight: 84, textAlignVertical: 'top' }]}
        />
      </View>
    )
  }

  function switchMode(next: EditorMode) {
    if (manual.current.size) {
      setError('请先保存当前修改，再管理公开资料。')
      return
    }
    setMode(next)
    setError('')
    setDraft(initialDraft(item, next !== 'personal'))
    scroll.current?.scrollTo({ y: 0, animated: false })
  }

  function back() {
    if (submitting.current) return
    if (discard) return setDiscard(false)
    if (manual.current.size) return setDiscard(true)
    if (personal) onClose()
    else switchMode('personal')
  }

  async function submit() {
    if (submitting.current) return
    if (discard) {
      manual.current.clear()
      setDiscard(false)
      if (personal) onClose()
      else switchMode('personal')
      return
    }
    submitting.current = true
    setPending(true)
    setError('')
    try {
      await onSubmit(buildCommand(item, draft, mode))
      onClose()
    } catch (e) {
      setError((e instanceof Error && e.message) || '保存失败，请重试')
    } finally {
      submitting.current = false
      setPending(false)
    }
  }

  return (
    <Modal visible animationType="slide" onRequestClose={back}>
      <SafeAreaView style={styles.page}>
        <KeyboardAvoidingView
          style={s.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={s.topBar}>
            <Text style={[s.title, s.flex]}>{discard ? '放弃更改？' : title}</Text>
            <Pressable style={s.circle} disabled={pending} onPress={back} accessibilityLabel="关闭">
              <X color={ink} />
            </Pressable>
          </View>
          <ScrollView
            ref={scroll}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            pointerEvents={pending ? 'none' : 'auto'}
            contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 12, gap: 12 }}
          >
            {discard ? (
              <Text style={s.body}>未保存的更改将丢失。</Text>
            ) : mode === 'unpublish' ? (
              <Text style={s.body}>
                「{draft.name}」将从抽屉和 AI
                推荐中移除，仍保留在你的口袋中。已有的收藏关联和评价会保留。
              </Text>
            ) : (
              <>
                {personal && item?.owned && (
                  <View style={[s.glass, styles.card]}>
                    <Text style={s.small}>
                      {item.published ? '已公开 · 下面的个人修改不会影响抽屉。' : '仅自己可见'}
                    </Text>
                    {item.published ? (
                      <View style={styles.wrap}>
                        <Pressable onPress={() => switchMode('editPublic')} style={s.pill}>
                          <Text style={s.link}>编辑公开资料</Text>
                        </Pressable>
                        <Pressable onPress={() => switchMode('unpublish')} style={s.pill}>
                          <Text style={s.link}>取消公开</Text>
                        </Pressable>
                      </View>
                    ) : locked ? (
                      <Text style={styles.warning}>该链接可能含敏感信息，仅自己可见。</Text>
                    ) : (
                      <Pressable onPress={() => switchMode('publish')} style={s.pill}>
                        <Text style={s.link}>公开到抽屉</Text>
                      </Pressable>
                    )}
                  </View>
                )}
                <View style={[s.glass, styles.card]}>
                  {!personal ? (
                    <>
                      <Text style={s.small}>
                        以下内容会展示在抽屉中，并可用于 AI
                        推荐。个人备注、评分、文件夹和使用记录仅自己可见。
                      </Text>
                      {!!logo && <Image source={{ uri: logo }} style={styles.logo} />}
                      <Text selectable style={s.body}>
                        {draft.url}
                      </Text>
                      <Text style={styles.warning}>
                        请确认网址和参数不含密钥、登录凭据或个人信息。
                        {item?.toolId
                          ? '保留现有公开图标。'
                          : logo || item?.customIcon
                            ? '将同时公开当前收藏图标。'
                            : '使用默认类型图标。'}
                      </Text>
                    </>
                  ) : !item?.toolId ? (
                    <>
                      {field('url', '网站地址', 'https://')}
                      {!item && (
                        <Text style={s.small}>
                          {locked
                            ? '此链接不会发起预览请求。'
                            : preview
                              ? hint || '正在识别网站，可直接填写和保存。'
                              : '仅识别公开网页，不发送查询参数和片段。'}
                        </Text>
                      )}
                    </>
                  ) : (
                    <Text selectable style={s.small}>
                      {draft.url || '该工具已下架'}
                    </Text>
                  )}
                  {field('name', '名称')}
                  {!personal || !item?.toolId ? (
                    <>
                      {!personal && item?.publicInfo?.inspirationOnly ? (
                        <Text style={s.body}>创意灵感 · 仅在灵感专区展示</Text>
                      ) : (
                        <Choices
                          title="资源分类"
                          options={COLLECTION_CATEGORIES}
                          value={collectionCategory(draft)}
                          change={(key) => edit('resourceType', key)}
                        />
                      )}
                      {field('tags', '标签（选填）', '用逗号分隔，最多 8 个')}
                    </>
                  ) : null}
                  {field('description', '描述（选填）')}
                </View>
                {personal && (
                  <>
                    <View style={[s.glass, styles.card]}>
                      {icons.length > 0 && (
                        <View style={s.row}>
                          {icons.map((uri, i) => (
                            <Pressable
                              key={i}
                              style={[s.circle, draft.iconDataUrl === uri && s.selected]}
                              accessibilityLabel={'网站图标 ' + (i + 1)}
                              onPress={() => {
                                edit('icon', '')
                                edit('iconDataUrl', uri)
                              }}
                            >
                              <Image source={{ uri }} style={styles.logo} />
                            </Pressable>
                          ))}
                        </View>
                      )}
                      <Choices
                        title="收藏图标"
                        value={draft.iconDataUrl ? 'auto' : draft.icon}
                        options={{
                          '': item?.originalLogo || item?.iconUrl ? '原图标' : '按类型显示',
                          ...presets,
                        }}
                        change={(key) => {
                          edit('icon', key)
                          edit('iconDataUrl', undefined)
                        }}
                      />
                      <Choices
                        title="文件夹"
                        options={{
                          '': '未分组',
                          ...Object.fromEntries(folders.map((f) => [f.id, f.name])),
                        }}
                        value={draft.folderId ?? ''}
                        change={(key) => edit('folderId', key || null)}
                      />
                      <Choices
                        title="使用状态"
                        options={{ want: '想用', using: '在用' }}
                        value={draft.usageStatus}
                        change={(key) => edit('usageStatus', key === 'using' ? 'using' : 'want')}
                      />
                      <Choices
                        title="个人评分"
                        options={{
                          '': '未评分',
                          1: '1 星',
                          2: '2 星',
                          3: '3 星',
                          4: '4 星',
                          5: '5 星',
                        }}
                        value={String(draft.personalRating ?? '')}
                        change={(key) => edit('personalRating', Number(key) || null)}
                      />
                      {field('personalNote', '个人备注（仅自己可见）')}
                    </View>
                  </>
                )}
              </>
            )}
          </ScrollView>
          <View style={styles.footer}>
            {!item && !discard && (
              <View style={s.row}>
                <View style={s.flex}>
                  <Text style={s.name}>仅自己可见</Text>
                  <Text style={s.small}>
                    {locked
                      ? '敏感或内部链接仅保存到口袋。'
                      : draft.privateOnly
                        ? '不会公开新工具。'
                        : '新工具会公开到抽屉，已有工具仅收藏。'}
                  </Text>
                </View>
                <Switch
                  accessibilityLabel="仅自己可见"
                  disabled={pending || locked}
                  value={locked || draft.privateOnly}
                  onValueChange={(value) => edit('privateOnly', value)}
                />
              </View>
            )}
            {!!error && !discard && (
              <Text accessibilityRole="alert" style={styles.warning}>
                {error}
              </Text>
            )}
            <View style={s.row}>
              <Pressable style={s.pill} disabled={pending} onPress={back}>
                <Text style={s.body}>{discard ? '返回编辑' : personal ? '取消' : '返回'}</Text>
              </Pressable>
              <Pressable
                style={[s.primary, discard && { backgroundColor: '#af3939' }]}
                disabled={pending}
                onPress={submit}
              >
                <Text style={s.white}>{pending ? '处理中…' : discard ? '放弃更改' : action}</Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  )
}
