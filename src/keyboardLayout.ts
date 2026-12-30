// The root may already have been resized by Android. Reserve only the overlap.
export function keyboardOverlap(rootHeight: number, keyboardTop: number | undefined) {
  if (keyboardTop === undefined || keyboardTop <= 0) return 0
  return Math.max(0, rootHeight - keyboardTop)
}
