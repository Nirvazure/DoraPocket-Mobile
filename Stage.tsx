import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AppState, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native'
import { Canvas, useThree, modelBytes } from './src/platform'
import { Box3, Mesh, MeshStandardMaterial, Vector3 } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

// Three's GLTFLoader expects browser-style user agent detection.
if (typeof navigator !== 'undefined' && !navigator.userAgent) {
  Object.defineProperty(navigator, 'userAgent', { value: 'ReactNative', configurable: true })
}

const model = require('./assets/dora.glb')

async function loadModel() {
  const bytes = await modelBytes(model)
  const { scene } = await new GLTFLoader().parseAsync(bytes, '')
  // GLTFLoader can resolve successfully even when the embedded image fails.
  let textured = false
  scene.traverse((node) => {
    const mesh = node as Mesh
    if (mesh.isMesh && (mesh.material as MeshStandardMaterial).emissiveMap) textured = true
  })
  if (!textured) throw new Error('模型贴图加载失败')
  const bounds = new Box3().setFromObject(scene)
  scene.position.sub(bounds.getCenter(new Vector3()))
  return { scene, size: bounds.getSize(new Vector3()) }
}

type Model = Awaited<ReturnType<typeof loadModel>>

function Figure({ data, angle }: { data: Model; angle: number }) {
  const viewport = useThree((state) => state.viewport)
  const scale = Math.min(
    (viewport.width * 0.87) / data.size.x,
    (viewport.height * 0.88) / data.size.y,
  )
  return (
    <group scale={scale} rotation-y={angle}>
      <primitive object={data.scene} />
    </group>
  )
}

class StageBoundary extends Component<{ children: ReactNode; onError: () => void }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(error: Error) {
    console.error(error)
    this.props.onError()
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

export function Stage({
  figureLimit,
  visible,
  status,
  compact,
  listening,
  talking,
  thinking,
}: {
  figureLimit: number
  status: string
  compact: boolean
  listening: boolean
  talking: boolean
  thinking: boolean
  visible: boolean
}) {
  const [data, setData] = useState<Model>()
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [active, setActive] = useState(AppState.currentState !== 'background')
  const [angle, setAngle] = useState(0)
  const rotation = useRef(0)
  const frame = useRef<number | null>(null)
  const gesture = useMemo(() => {
    let origin = 0
    function rotate(value: number) {
      rotation.current = value
      setAngle(value)
    }
    function recenter() {
      // Return along the shortest arc, even after a full turn.
      const from = Math.atan2(Math.sin(rotation.current), Math.cos(rotation.current))
      const start = performance.now()
      function tick() {
        const progress = Math.min(1, (performance.now() - start) / 320)
        rotate(progress === 1 ? 0 : from * (1 - progress) ** 3)
        frame.current = progress < 1 ? requestAnimationFrame(tick) : null
      }
      tick()
    }
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 4,
      onPanResponderGrant: () => {
        if (frame.current !== null) cancelAnimationFrame(frame.current)
        frame.current = null
        origin = rotation.current
      },
      onPanResponderMove: (_, g) => rotate(origin + g.dx / 100),
      onPanResponderRelease: recenter,
      onPanResponderTerminate: recenter,
    })
  }, [])

  useEffect(() => {
    if (!visible || !active) {
      rotation.current = 0
      setAngle(0)
    }
    return () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current)
      frame.current = null
    }
  }, [active, visible])

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) =>
      setActive(state === 'active'),
    )
    return () => subscription.remove()
  }, [])

  useEffect(() => {
    if (data) return
    let cancelled = false
    loadModel()
      .then((result) => {
        if (!cancelled) setData(result)
      })
      .catch((error) => {
        console.error(error)
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [attempt, data])

  const [stageHeight, setStageHeight] = useState(0)
  const size = Math.min(stageHeight, figureLimit)
  const ready = Boolean(data) && !failed
  return (
    <View style={styles.screen}>
      <View
        style={styles.stage}
        onLayout={(event) => setStageHeight(event.nativeEvent.layout.height)}
        {...gesture.panHandlers}
        collapsable={false}
      >
        {ready && size > 0 && (
          <View
            pointerEvents="none"
            style={[styles.shadow, { width: size * 0.58, top: (stageHeight + size * 0.72) / 2 }]}
          />
        )}
        {data && !failed && active && visible && size > 0 && (
          <StageBoundary key={attempt} onError={() => setFailed(true)}>
            <View pointerEvents="none" style={{ width: size, height: size, position: 'absolute' }}>
              <Canvas
                frameloop="demand"
                camera={{ position: [0, 0, 4.35], fov: 42 }}
                gl={{ alpha: true, antialias: true }}
                onCreated={({ gl }) => gl.setClearColor(0, 0)}
              >
                <ambientLight intensity={1.2} />
                <hemisphereLight args={['#cfe8ff', '#404040', 0.6]} />
                <directionalLight
                  position={[0, 5, 5]}
                  intensity={2}
                  color={talking ? '#ffeac3' : listening ? '#c4fff9' : '#ffffff'}
                />
                <group
                  rotation-x={listening ? 0.1 : 0}
                  rotation-z={thinking ? -0.07 : talking ? 0.04 : 0}
                >
                  <Figure data={data} angle={angle} />
                </group>
              </Canvas>
            </View>
          </StageBoundary>
        )}
        {!ready && (
          <Text style={styles.hint}>{failed ? '暂时无法展示模型' : '正在读取本地模型'}</Text>
        )}
        {failed && (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setFailed(false)
              setAttempt((n) => n + 1)
            }}
            style={{ padding: 12 }}
          >
            <Text style={styles.hint}>重新加载</Text>
          </Pressable>
        )}
      </View>
      {ready && (
        <View style={styles.caption}>
          {!compact && !listening && (
            <View style={styles.bubble}>
              <View style={styles.tail} />
              <Text style={styles.greeting}>遇到什么难题啦？说给我听听吧！</Text>
            </View>
          )}
          <View style={styles.statusRow}>
            <View style={[styles.dot, listening && { backgroundColor: '#16a37e' }]} />
            <Text numberOfLines={1} accessibilityLiveRegion="polite" style={styles.hint}>
              {status}
            </Text>
          </View>
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  shadow: {
    position: 'absolute',
    height: 12,
    borderRadius: 100,
    backgroundColor: '#50688014',
    boxShadow: '0 0 23px 12px #44658516',
  },
  caption: { marginHorizontal: 19, gap: 6, paddingVertical: 5, alignItems: 'flex-start' },
  bubble: {
    backgroundColor: '#fff',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 19,
    borderBottomLeftRadius: 5,
    boxShadow: '0 3px 12px #1b557214',
    maxWidth: '96%',
  },
  tail: {
    width: 13,
    height: 13,
    backgroundColor: 'white',
    position: 'absolute',
    top: -5,
    left: 48,
    transform: [{ rotate: '45deg' }],
  },
  greeting: { fontSize: 15, lineHeight: 22, color: '#173b56', fontWeight: '500' },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginLeft: 5 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#009ee8' },
  hint: { textAlign: 'center', fontSize: 12, color: '#516e85' },
})
