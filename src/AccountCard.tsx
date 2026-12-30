import { useState } from 'react'
import { ActivityIndicator, Pressable, Text, View } from 'react-native'
import { Image } from 'expo-image'
import { LogOut, RefreshCw, UserRound, CloudUpload, CodeXml } from 'lucide-react-native'
import { usePocket } from './pocket'
import { s, ink, muted, blue } from './theme'
export function Avatar({ size = 22 }: { size?: number }) {
  const url = usePocket((st) => st.profile?.avatarSrc)
  const [broken, setBroken] = useState<string>()
  if (!url || !url.startsWith('https://') || broken === url)
    return <UserRound color={ink} size={size} />
  return (
    <Image
      source={{ uri: url }}
      cachePolicy="memory"
      recyclingKey={url}
      onError={() => setBroken(url)}
      style={{ width: size, height: size, borderRadius: size / 2 }}
    />
  )
}
export function AccountCard() {
  const {
    owner,
    profile,
    busy,
    syncing,
    issue,
    changes,
    guestCount,
    connect,
    disconnect,
    refresh,
  } = usePocket()
  const [confirm, setConfirm] = useState(false)
  const disabled = busy || syncing
  return (
    <View style={[s.glass, { padding: 20, gap: 15 }]}>
      <View style={s.row}>
        <View style={[s.circle, { width: 56, height: 56, borderRadius: 28 }]}>
          <Avatar size={owner ? 54 : 30} />
        </View>
        <View style={s.flex}>
          <Text numberOfLines={1} style={s.name}>
            {profile?.nickname ?? (owner ? '我的账号' : '本机访客')}
          </Text>
          <Text style={s.small} numberOfLines={1}>
            {profile?.email || (owner ? 'GitHub 账号' : '登录后可同步 Web 端的口袋')}
          </Text>
        </View>
      </View>
      {profile?.bio ? <Text style={s.body}>{profile.bio}</Text> : null}
      {profile?.company || profile?.website ? (
        <Text style={s.small}>
          {[profile.company, profile.website].filter(Boolean).join(' · ')}
        </Text>
      ) : null}
      {!!issue && <Text style={[s.small, { color: '#a13d50' }]}>{issue}</Text>}
      {!owner ? (
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          style={[s.primary, { flex: 0, minHeight: 48 }]}
          onPress={() => void connect()}
        >
          {busy ? <ActivityIndicator color="white" /> : <CodeXml color="white" size={20} />}
          <Text style={s.white}>{busy ? '正在连接…' : '使用 GitHub 登录'}</Text>
        </Pressable>
      ) : (
        <>
          <View style={s.row}>
            <Pressable
              disabled={disabled}
              onPress={() => void refresh()}
              style={[s.row, s.flex]}
              accessibilityRole="button"
            >
              {syncing ? <ActivityIndicator color={blue} /> : <RefreshCw color={blue} size={17} />}
              <Text style={s.link}>
                {syncing
                  ? '正在同步…'
                  : changes.length
                    ? '重试同步 (' + changes.length + ')'
                    : '同步口袋'}
              </Text>
            </Pressable>
            <Pressable
              style={s.row}
              disabled={disabled}
              accessibilityRole="button"
              onPress={() => void disconnect()}
            >
              <LogOut size={17} color={muted} />
              <Text style={s.small}>退出登录</Text>
            </Pressable>
          </View>
          {guestCount > 0 && profile && (
            <View style={{ gap: 10 }}>
              <Text style={s.body}>
                游客口袋有 {guestCount} 件道具。
                {confirm
                  ? '确认合并到「' + profile.nickname + '」？已同步的道具会从游客口袋移除。'
                  : '可按需合并，已有收藏不会重复添加。'}
              </Text>
              <View style={s.row}>
                <Pressable
                  disabled={disabled}
                  accessibilityRole="button"
                  style={s.row}
                  onPress={() => {
                    if (confirm) void refresh(true)
                    setConfirm(!confirm)
                  }}
                >
                  <CloudUpload color={blue} size={19} />
                  <Text style={s.link}>{confirm ? '确认合并' : '合并游客收藏'}</Text>
                </Pressable>
                {confirm && (
                  <Pressable onPress={() => setConfirm(false)}>
                    <Text style={s.small}>取消</Text>
                  </Pressable>
                )}
              </View>
            </View>
          )}
        </>
      )}
    </View>
  )
}
