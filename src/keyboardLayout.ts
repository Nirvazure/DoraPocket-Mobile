// The root may already have been resized by Android. Reserve only the overlap.
export function keyboardOverlap(rootHeight: number, keyboardTop: number | undefined) {
  if (keyboardTop === undefined || keyboardTop <= 0) return 0
  return Math.max(0, rootHeight - keyboardTop)
}

// Measure the space between the header and composer, independently of streamed content.
export function taskLayout(width: number, height: number, answer: boolean) {
  // One square canvas size for idle, input, generation and the final answer.
  const figureLimit = Math.max(0, Math.min(232, Math.round(width * 0.62)))
  const stageHeight = !answer ? height : height < 350 ? 0 : Math.min(figureLimit + 32, height - 230)
  return { stageHeight, figureLimit }
}
