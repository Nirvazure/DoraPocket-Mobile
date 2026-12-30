export function audioFile(data: ArrayBuffer) {
  const uri = URL.createObjectURL(new Blob([data], { type: 'audio/mpeg' }))
  return { uri, remove: () => URL.revokeObjectURL(uri) }
}
