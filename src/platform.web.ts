import { Asset } from 'expo-asset'
export { Canvas, useThree } from '@react-three/fiber'
export function read(key: string) {
  return localStorage.getItem(key === 'pocket-v1.json' ? 'dora-demo' : key)
}
export function write(key: string, value: string) {
  localStorage.setItem(key, value)
}
export async function modelBytes(moduleId: number) {
  const res = await fetch(Asset.fromModule(moduleId).uri)
  if (!res.ok) throw new Error('模型资源不可用')
  return res.arrayBuffer()
}
