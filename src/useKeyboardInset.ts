import { useEffect, useState } from 'react'
import { Keyboard, Platform, type KeyboardEvent } from 'react-native'
import { keyboardOverlap } from './keyboardLayout'

export function useKeyboardInset() {
  const [height, setHeight] = useState(0)
  const [top, setTop] = useState<number | undefined>(() => Keyboard.metrics?.()?.screenY)
  useEffect(() => {
    if (Platform.OS === 'web') {
      const viewport = window.visualViewport
      if (!viewport) return
      const update = () =>
        setTop(
          viewport.scale === 1 && window.innerHeight - viewport.height > 90
            ? viewport.height + viewport.offsetTop
            : undefined,
        )
      update()
      viewport.addEventListener('resize', update)
      viewport.addEventListener('scroll', update)
      return () => {
        viewport.removeEventListener('resize', update)
        viewport.removeEventListener('scroll', update)
      }
    }
    const ios = Platform.OS === 'ios'
    const change = (event: KeyboardEvent) => {
      if (ios) Keyboard.scheduleLayoutAnimation(event)
      setTop(event.endCoordinates.screenY)
    }
    const show = Keyboard.addListener(ios ? 'keyboardWillChangeFrame' : 'keyboardDidShow', change)
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', (event) => {
      if (ios) Keyboard.scheduleLayoutAnimation(event)
      setTop(undefined)
    })
    setTop(Keyboard.metrics()?.screenY)
    return () => {
      show.remove()
      hide.remove()
    }
  }, [])
  return { open: top !== undefined && top > 0, inset: keyboardOverlap(height, top), setHeight }
}
