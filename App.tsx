import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert, BackHandler, Image, Keyboard, Platform, Pressable, Text, View } from 'react-native'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import { StatusBar } from 'expo-status-bar'
import { LinearGradient } from 'expo-linear-gradient'
import { Archive, Bell, Wallet, MessagesSquare } from 'lucide-react-native'
import { QueryClientProvider } from '@tanstack/react-query'
import { shuffled, type Viewer } from './catalog'
import { taskLayout } from './src/keyboardLayout'
import { useKeyboardInset } from './src/useKeyboardInset'
import { DoraWordmark } from './src/DoraWordmark'
import { Stage } from './Stage'
import { s, blue, ink, muted } from './src/theme'
import { Avatar } from './src/AccountCard'
import { useAccountSync, usePocket } from './src/pocket'
import { client, useCatalog } from './src/queries'
import { fetchRandom } from './src/api'
import { Composer } from './src/Composer'
import { useAssistant } from './src/useAssistant'
import { Results } from './src/Results'
import { Detail } from './src/Detail'
import { AccountLibrary } from './src/AccountLibrary'
import { Library } from './src/Library'
import { Conversation } from './src/Conversation'
import { Profile } from './src/Profile'

const tabs = ['口袋', 'Dora', '抽屉'] as const
type Tab = (typeof tabs)[number]

export default function App() {
  return (
    <QueryClientProvider client={client}>
      <Shell />
    </QueryClientProvider>
  )
}

function Shell() {
  const keyboard = useKeyboardInset()
  const catalog = useCatalog()
  const voice = usePocket((state) => state.pocket.voice)
  const [tab, setTab] = useState<Tab>('Dora')
  const [viewer, setViewer] = useState<Viewer>()
  const [historyOpen, setHistoryOpen] = useState(false)
  const [profile, setProfile] = useState(false)
  const home = tab === 'Dora' && !profile && !viewer
  useAccountSync(tab === '口袋' && !viewer && !profile)
  const account = usePocket((st) => st.owner)
  const legacy = usePocket((st) => st.legacy)
  const assistant = useAssistant(home || !!viewer?.onAction)
  useEffect(() => {
    assistant.clearHistory()
    setViewer(undefined)
    setHistoryOpen(false)
  }, [account])
  const result = assistant.answer
  const [room, setRoom] = useState({ width: 0, height: 0 })
  const layout = taskLayout(room.width, room.height, !!result)
  const [busy, setBusy] = useState(false)
  const previous = useRef('')
  const pending = useRef<AbortController | null>(null)
  const onSeen = useCallback((url: string) => {
    previous.current = url
  }, [])
  function cancelDoor() {
    pending.current?.abort()
    pending.current = null
    setBusy(false)
  }
  const close = () => setViewer(undefined)
  function show(v: Viewer) {
    cancelDoor()
    Keyboard.dismiss()
    if (v.onAction) assistant.stopSpeech()
    else assistant.reset()
    setViewer(v)
  }
  async function door() {
    if (pending.current) return
    Keyboard.dismiss()
    const request = new AbortController()
    pending.current = request
    setBusy(true)
    let first
    try {
      if (!catalog.isError) first = await fetchRandom(request.signal)
    } catch {
      /* Use the validated directory below when the random endpoint is unavailable. */
    }
    if (request.signal.aborted) return
    const tools = client.getQueryData<Viewer['list']>(['catalog']) ?? []
    const list = shuffled(tools, previous.current, first)
    if (list.length) {
      show({ title: '任意门', list, index: 0 })
      return
    }
    cancelDoor()
    const message = '任意门暂时打不开，请检查网络后再试。'
    if (Platform.OS === 'web') window.alert(message)
    else Alert.alert(message)
  }
  useEffect(() => () => pending.current?.abort(), [])
  useEffect(() => {
    const back = () => {
      cancelDoor()
      if (historyOpen) {
        setHistoryOpen(false)
        return true
      }
      if (assistant.record) {
        assistant.cancelRecording()
        return true
      }
      if (result && !viewer) {
        assistant.reset()
        return true
      }
      if (viewer) {
        close()
        return true
      }
      if (profile) {
        setProfile(false)
        return true
      }
      if (tab !== 'Dora') {
        setTab('Dora')
        return true
      }
      return false
    }
    if (Platform.OS === 'web') {
      const key = (e: KeyboardEvent) => {
        if (e.key === 'Escape') back()
      }
      window.addEventListener('keydown', key)
      return () => window.removeEventListener('keydown', key)
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', back)
    return () => sub.remove()
  }, [!!result, !!assistant.record, viewer, profile, tab, historyOpen])
  const header = (
    <View style={s.topBar}>
      <Image
        source={require('./assets/pocket.png')}
        style={s.brand}
        resizeMode="contain"
        accessible={false}
      />
      {tab === 'Dora' ? (
        <DoraWordmark compact={keyboard.open} />
      ) : (
        <Text accessibilityRole="header" style={[s.flex, s.brandText]}>
          {tab}
        </Text>
      )}
      {tab === 'Dora' && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="查看对话"
          style={s.avatar}
          onPress={() => {
            Keyboard.dismiss()
            assistant.cancelRecording()
            assistant.stopSpeech()
            setHistoryOpen(true)
          }}
        >
          <MessagesSquare size={21} color={ink} />
        </Pressable>
      )}
      <Pressable
        style={s.avatar}
        accessibilityRole="button"
        accessibilityLabel="个人中心"
        onPress={() => {
          Keyboard.dismiss()
          cancelDoor()
          setProfile(true)
        }}
      >
        <Avatar size={account ? 40 : 22} />
      </Pressable>
    </View>
  )
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <LinearGradient
        colors={['#bdeaff', '#edf6ff', '#e8eff8']}
        locations={[0, 0.48, 1]}
        start={{ x: 1, y: 0 }}
        end={{ x: 0.3, y: 1 }}
        style={s.flex}
      >
        <View
          onLayout={(event) => keyboard.setHeight(event.nativeEvent.layout.height)}
          style={[
            s.flex,
            { paddingBottom: keyboard.inset },
            (profile || viewer || historyOpen) && s.hidden,
          ]}
        >
          <SafeAreaView edges={['top', 'left', 'right']} style={s.flex}>
            {header}
            <View style={[s.flex, !home && s.hidden]}>
              <View
                style={[s.flex, { minHeight: 0 }]}
                onLayout={(e) => {
                  const { width, height } = e.nativeEvent.layout
                  if (height > 0 && width > 0)
                    setRoom((prev) =>
                      prev.width === width && prev.height === height ? prev : { width, height },
                    )
                }}
              >
                <View style={result ? { height: layout.stageHeight, overflow: 'hidden' } : s.flex}>
                  <Stage
                    figureLimit={layout.figureLimit}
                    visible={home && !historyOpen && layout.stageHeight > 0}
                    status={assistant.status}
                    compact={!!result || keyboard.open}
                    listening={!!assistant.record}
                    talking={assistant.speaking}
                    thinking={!!result?.pending}
                  />
                </View>
                {result && (
                  <Results
                    assistant={assistant}
                    show={show}
                    door={door}
                    busy={busy}
                    catalog={catalog}
                  />
                )}
              </View>
              <Composer
                key={(account ?? 'guest') + String(voice)}
                voice={voice}
                assistant={assistant}
              />
            </View>
            {(['口袋', '抽屉'] as const).map((t) => (
              <View key={t} style={[s.flex, tab !== t && s.hidden]}>
                {account && !legacy && t === '口袋' ? (
                  <AccountLibrary key={account} show={show} />
                ) : (
                  <Library
                    key={account ?? 'guest'}
                    pocket={t === '口袋'}
                    visible={tab === t && !profile && !viewer}
                    {...{ catalog, show, door, busy }}
                  />
                )}
              </View>
            ))}
          </SafeAreaView>
          <SafeAreaView
            edges={['bottom', 'left', 'right']}
            style={[s.bottomBar, keyboard.open && s.hidden]}
          >
            {tabs.map((item) => {
              const selected = tab === item
              const Icon = item === '抽屉' ? Archive : Wallet
              const color = selected ? blue : muted
              return (
                <Pressable
                  key={item}
                  accessibilityRole="tab"
                  accessibilityLabel={item}
                  accessibilityState={{ selected }}
                  onPress={() => {
                    Keyboard.dismiss()
                    cancelDoor()
                    setTab(item)
                  }}
                  style={s.tab}
                >
                  {item === 'Dora' ? (
                    <View style={[s.homeCircle, selected && s.homeActive]}>
                      <Bell
                        size={30}
                        color={selected ? 'white' : blue}
                        strokeWidth={2.1}
                        fill={selected ? '#ffd049' : '#ffe896'}
                      />
                    </View>
                  ) : (
                    <>
                      <View style={[s.tabIcon, selected && s.selected]}>
                        <Icon size={21} color={color} strokeWidth={selected ? 2.4 : 1.8} />
                      </View>
                      <Text
                        style={{
                          fontSize: 12,
                          lineHeight: 17,
                          fontWeight: selected ? '700' : '500',
                          color,
                        }}
                      >
                        {item}
                      </Text>
                    </>
                  )}
                </Pressable>
              )
            })}
          </SafeAreaView>
        </View>
        {historyOpen && <Conversation assistant={assistant} close={() => setHistoryOpen(false)} />}
        {viewer && <Detail {...{ viewer, close, onSeen }} />}
        {profile && !viewer && <Profile close={() => setProfile(false)} />}
      </LinearGradient>
    </SafeAreaProvider>
  )
}
