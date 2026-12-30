import { File, Paths } from 'expo-file-system'
import { Asset } from 'expo-asset'
export { Canvas, useThree } from '@react-three/fiber/native'
export function read(key: string) {
  const file = new File(Paths.document, key)
  return file.exists ? file.textSync() : null
}
export function write(key: string, value: string) {
  const file = new File(Paths.document, key)
  const temp = new File(Paths.document, key + '.tmp')
  temp.writeSync(value)
  temp.moveSync(file, { overwrite: true })
}
export async function modelBytes(moduleId: number) {
  const asset = await Asset.fromModule(moduleId).downloadAsync()
  if (!asset.localUri) throw new Error('模型资源不可用')
  return new File(asset.localUri).arrayBuffer()
}
