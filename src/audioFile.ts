import { File, Paths } from 'expo-file-system'
import { randomUUID } from 'expo-crypto'
export function audioFile(data: ArrayBuffer) {
  const file = new File(Paths.cache, randomUUID() + '.mp3')
  file.writeSync(new Uint8Array(data))
  return {
    uri: file.uri,
    remove: () => {
      if (file.exists) file.delete()
    },
  }
}
