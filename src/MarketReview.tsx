import { useState } from 'react'
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, View } from 'react-native'
import { Star, X } from 'lucide-react-native'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import type { Tool } from '../catalog'
import { mobileRequest } from './accountApi'
import { usePocket } from './pocket'
import { s, blue, muted } from './theme'

const reasons = {
  up: {
    fast_to_start: '上手快',
    great_result: '结果好',
    chinese_friendly: '中文友好',
    no_login: '不用登录',
    beginner_friendly: '适合新手',
    time_saving: '省时间',
    worth_saving: '值得收进口袋',
  },
  down: {
    too_complex: '太复杂',
    needs_login: '需要登录',
    too_expensive: '太贵',
    average_result: '结果一般',
    unstable: '不够稳定',
    not_for_this_task: '不适合这次任务',
    high_learning_cost: '学习成本高',
  },
}
const review = z.object({
  toolId: z.string(),
  vote: z.enum(['up', 'down']),
  starRating: z.int().min(1).max(5),
  selectedTags: z.array(z.string()),
})
const reviews = z.object({
  feedback: z.array(review),
  aggregates: z.record(z.string(), z.object({ averageStar: z.number(), reviewCount: z.number() })),
})
type Review = z.infer<typeof review>
async function feedback(owner: string, input?: Review) {
  if (owner !== usePocket.getState().owner) throw Error('账号已切换')
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 20000)
  try {
    const response = await mobileRequest('/api/me/market/feedback', {
      signal: ctrl.signal,
      method: input ? 'POST' : 'GET',
      body: input ? JSON.stringify(input) : undefined,
    })
    if (response.status === 404) throw Error('工具已下架或评价服务尚未上线')
    if (response.status === 401) throw Error('请重新登录')
    if (!response.ok) throw Error('评价服务暂不可用')
    return reviews.parse(await response.json())
  } finally {
    clearTimeout(timer)
  }
}

export function MarketReview({ tool }: { tool: Tool }) {
  const owner = usePocket((st) => st.owner)
  const [visible, setVisible] = useState(false)
  const close = () => setVisible(false)
  return (
    <>
      <Pressable
        style={s.circle}
        accessibilityRole="button"
        accessibilityLabel="评价工具"
        onPress={() => setVisible(true)}
      >
        <Star size={21} color={blue} />
      </Pressable>
      {visible && (
        <Modal visible transparent animationType="slide" onRequestClose={close}>
          <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: '#12354d66' }}>
            <Pressable style={s.flex} onPress={close} accessibilityLabel="收起评价" />
            <View
              style={{
                maxHeight: '88%',
                backgroundColor: '#effaff',
                borderTopLeftRadius: 28,
                borderTopRightRadius: 28,
              }}
            >
              <ScrollView contentContainerStyle={{ gap: 16, padding: 20, paddingBottom: 42 }}>
                <View style={s.row}>
                  <Text style={[s.name, s.flex]} numberOfLines={2}>
                    {tool.name} · 工具评价
                  </Text>
                  <Pressable style={s.circle} accessibilityLabel="关闭" onPress={close}>
                    <X color={muted} />
                  </Pressable>
                </View>
                {owner ? (
                  <ReviewPanel key={owner} owner={owner} toolId={tool.id} close={close} />
                ) : (
                  <>
                    {tool.ratingSummary && (
                      <Text style={s.small}>
                        {tool.ratingSummary.upvotes} 人推荐 · {tool.ratingSummary.downvotes}{' '}
                        人不推荐
                      </Text>
                    )}
                    <Text style={s.body}>在个人中心登录后即可评价工具。</Text>
                  </>
                )}
              </ScrollView>
            </View>
          </View>
        </Modal>
      )}
    </>
  )
}

function ReviewPanel({
  owner,
  toolId,
  close,
}: {
  owner: string
  toolId: string
  close: () => void
}) {
  const client = useQueryClient()
  const queryKey = ['market-reviews', owner]
  const query = useQuery({ queryKey, queryFn: () => feedback(owner), retry: false, staleTime: 0 })
  const submit = useMutation({
    mutationFn: (input: Review) => feedback(owner, input),
    onSuccess: (data) => {
      client.setQueryData(queryKey, data)
      void client.invalidateQueries({ queryKey: ['catalog'] })
      close()
    },
  })
  const current = query.data?.feedback.find((row) => row.toolId === toolId)
  const stats = query.data?.aggregates[toolId]
  const [draft, setDraft] = useState<Review | null>(null)
  const { vote, starRating, selectedTags } = draft ??
    current ?? { vote: null, starRating: 0, selectedTags: [] }
  if (query.isFetching) return <ActivityIndicator color={blue} />
  if (!query.data || query.isError)
    return (
      <Pressable onPress={() => void query.refetch()}>
        <Text style={s.link}>评价加载失败，点此重试</Text>
      </Pressable>
    )
  const ready = vote && starRating > 0 && selectedTags.length > 0 && !submit.isPending
  return (
    <>
      <Text style={s.small}>
        {stats
          ? stats.averageStar.toFixed(1) + ' 分 · ' + stats.reviewCount + ' 条评价'
          : '还没有评价'}{' '}
        · 公开评价与个人评分独立
      </Text>
      <View style={s.row}>
        {(['up', 'down'] as const).map((value) => (
          <Pressable
            key={value}
            disabled={submit.isPending}
            onPress={() => {
              if (value !== vote) setDraft({ toolId, vote: value, starRating, selectedTags: [] })
            }}
            style={[s.pill, vote === value && { backgroundColor: blue }]}
          >
            <Text style={[s.link, vote === value && { color: 'white' }]}>
              {value === 'up' ? '推荐' : '不推荐'}
            </Text>
          </Pressable>
        ))}
      </View>
      {vote && (
        <>
          <View style={s.row}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Pressable
                key={n}
                hitSlop={5}
                disabled={submit.isPending}
                accessibilityLabel={n + ' 星'}
                onPress={() => setDraft({ toolId, vote, starRating: n, selectedTags })}
              >
                <Star
                  size={32}
                  color={n <= starRating ? '#e09714' : muted}
                  fill={n <= starRating ? '#ffcf67' : 'transparent'}
                />
              </Pressable>
            ))}
          </View>
          <Text style={s.small}>选择 1 至 3 个理由</Text>
          <View style={[s.row, { flexWrap: 'wrap' }]}>
            {Object.entries(reasons[vote]).map(([tag, label]) => {
              const active = selectedTags.includes(tag)
              return (
                <Pressable
                  key={tag}
                  disabled={submit.isPending || (!active && selectedTags.length >= 3)}
                  style={[s.pill, active && { backgroundColor: blue }]}
                  onPress={() =>
                    setDraft({
                      toolId,
                      vote,
                      starRating,
                      selectedTags: active
                        ? selectedTags.filter((t) => t !== tag)
                        : [...selectedTags, tag],
                    })
                  }
                >
                  <Text style={[s.small, active && { color: 'white' }]}>{label}</Text>
                </Pressable>
              )
            })}
          </View>
        </>
      )}
      {submit.isError && (
        <Text style={s.note}>
          {submit.error.message.startsWith('工具已下架')
            ? submit.error.message
            : '未能提交，请检查登录和网络后重试'}
        </Text>
      )}
      <Pressable
        disabled={!ready}
        style={[s.primary, { flex: 0, opacity: ready ? 1 : 0.5 }]}
        onPress={() => vote && submit.mutate({ toolId, vote, starRating, selectedTags })}
      >
        <Text style={s.white}>
          {submit.isPending ? '正在提交…' : current ? '更新评价' : '提交评价'}
        </Text>
      </Pressable>
    </>
  )
}
