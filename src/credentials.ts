import * as SecureStore from 'expo-secure-store'
import * as Browser from 'expo-web-browser'
import * as Linking from 'expo-linking'
import { redirect } from './accountModel'
export function readSecret(key: string) {
  return SecureStore.getItemAsync(key)
}
export function writeSecret(key: string, value: string | null) {
  return value === null
    ? SecureStore.deleteItemAsync(key)
    : SecureStore.setItemAsync(key, value, {
        keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
      })
}
export function initialCallback() {
  return Linking.getInitialURL()
}
export async function authorize(url: string) {
  const result = await Browser.openAuthSessionAsync(url, redirect)
  return result.type === 'success' ? result.url : null
}
