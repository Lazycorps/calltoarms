import type { CallDTO } from "#shared/types/api";

/** Répondre à un appel depuis n'importe quel écran */
export function useCallAnswer(call: () => CallDTO) {
  const live = useLiveStore();
  const { busy, run } = useAction();
  const answer = (response: "joining" | "soon" | "declined") =>
    run(async () => {
      await $fetch(`/api/calls/${call().id}/respond`, { method: "POST", body: { response } });
      await live.loadCalls();
    });
  const full = computed(() => call().slots !== null && call().taken >= call().slots!);
  const coming = computed(() => ["joining", "soon"].includes(call().myResponse ?? ""));
  return { busy, answer, full, coming };
}
