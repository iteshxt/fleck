/** A short tap in the hand when something catches. Only some phones can; elsewhere nothing happens. */
export function tick(): void {
  if (typeof navigator.vibrate === 'function' && matchMedia('(pointer: coarse)').matches) navigator.vibrate(8);
}
