import { useEffect, useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { z } from 'zod'
import { mobileRequest } from './accountApi'
import { usePocket } from './pocket'
import { read, write } from './platform'
import { s } from './theme'

const preferences = z.object({
  recommendationMode: z.enum(['market', 'web']).default('market'),
  recommendationLimit: z.union([z.literal(3), z.literal(5), z.literal(10)]).default(5),
  explanationMode: z.enum(['standard', 'brief']).default('standard'),
})
type Preferences = z.infer<typeof preferences>
const score = { 3: 90, 5: 80, 10: 70 }
const key = (owner: string | null) => 'recommendation-' + (owner ?? 'guest') + '.json'
function load(owner: string | null) {
  try {
    return preferences.parse(JSON.parse(read(key(owner)) ?? '{}'))
  } catch {
    return preferences.parse({})
  }
}
export function turnPreferences(owner: string | null) {
  const { recommendationMode, recommendationLimit, explanationMode } = load(owner)
  return {
    recommendationMode,
    recommendationLimit,
    minMatchScore: score[recommendationLimit],
    explanationMode: owner ? undefined : explanationMode,
  }
}

export function RecommendationSettings() {
  const owner = usePocket((st) => st.owner)
  return <Choices key={owner ?? 'guest'} owner={owner} />
}
function Choices({ owner }: { owner: string | null }) {
  const [value, setValue] = useState(() => load(owner))
  const [busy, setBusy] = useState(!!owner)
  const [issue, setIssue] = useState('')
  const [loaded, setLoaded] = useState(!owner)
  useEffect(() => {
    if (!owner) return
    const controller = new AbortController()
    mobileRequest('/api/me/settings', { signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) throw Error()
        const { explanationMode } = preferences
          .pick({ explanationMode: true })
          .parse(await r.json())
        setValue((v) => ({ ...v, explanationMode }))
        setLoaded(true)
      })
      .catch(() => {
        if (!controller.signal.aborted) setIssue('账号解释方式暂时无法读取，请重新进入个人中心')
      })
      .finally(() => setBusy(false))
    return () => controller.abort()
  }, [owner])
  async function update(change: Partial<Preferences>) {
    const next = { ...value, ...change }
    setIssue('')
    try {
      if (owner && change.explanationMode) {
        setBusy(true)
        const res = await mobileRequest('/api/me/settings', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(change),
        })
        if (!res.ok) throw Error()
        setLoaded(true)
      } else write(key(owner), JSON.stringify(next))
      setValue(next)
    } catch {
      setIssue('未能保存偏好，请重试')
    } finally {
      setBusy(false)
    }
  }
  function options<K extends keyof Preferences>(field: K, items: [Preferences[K], string][]) {
    return (
      <View style={[s.row, { flexWrap: 'wrap' }]}>
        {items.map(([option, label]) => {
          const selected = (field !== 'explanationMode' || loaded) && value[field] === option
          return (
            <Pressable
              key={option}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              disabled={busy}
              onPress={() => void update({ [field]: option })}
              style={[s.pill, selected && s.selected]}
            >
              <Text style={selected ? s.link : s.body}>{label}</Text>
            </Pressable>
          )
        })}
      </View>
    )
  }
  return (
    <View style={[s.glass, { padding: 20, gap: 12 }]}>
      <Text style={s.name}>推荐偏好</Text>
      <Text style={s.small}>搜索范围 · 混合模式也会给出抽屉外的建议</Text>
      {options('recommendationMode', [
        ['market', '仅搜抽屉'],
        ['web', '混合模式'],
      ])}
      <Text style={s.small}>最多推荐数量 · 最低匹配分</Text>
      {options('recommendationLimit', [
        [3, '3 件 · 90'],
        [5, '5 件 · 80'],
        [10, '10 件 · 70'],
      ])}
      <Text style={s.small}>解释方式{owner ? ' · 与账号同步' : ''}</Text>
      {options('explanationMode', [
        ['standard', '标准'],
        ['brief', '简短'],
      ])}
      {!!issue && <Text style={s.small}>{issue}</Text>}
    </View>
  )
}
