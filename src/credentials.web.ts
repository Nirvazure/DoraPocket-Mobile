import { preview } from './accountModel'
// The localhost preview retains a session only in the current browser tab.
export async function readSecret(key: string) {
  return sessionStorage.getItem(key)
}
export async function writeSecret(key: string, value: string | null) {
  if (value === null) sessionStorage.removeItem(key)
  else sessionStorage.setItem(key, value)
}
export async function initialCallback() {
  if (!location.hash.startsWith('#state=')) return null
  const url = location.href
  history.replaceState(null, '', location.pathname)
  return url
}
export async function authorize(url: string) {
  if (location.origin !== 'http://localhost:8097') throw Error('请在 ' + preview + ' 打开预览')
  location.assign(url)
  return null
}
