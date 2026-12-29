/** Heure courante, rafraîchie à intervalle régulier */
export function useClock(intervalMs: number) {
  const now = ref(Date.now());
  useIntervalFn(() => (now.value = Date.now()), intervalMs);
  return now;
}
