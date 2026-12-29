import type { LiveEvent } from "#shared/types/api";

/**
 * Recharge les données d'une page quand le serveur signale un changement, et à chaque ouverture
 * du flux : un signal émis avant la connexion ou pendant une coupure serait sinon perdu.
 */
export function useLiveRefresh(
  types: LiveEvent["type"][],
  refresh: () => Promise<unknown>,
  id?: () => string,
) {
  useEventBus<LiveEvent | { type: "resync" }>("live").on((event) => {
    const concerned =
      event.type === "resync" || (types.includes(event.type) && (!id || event.id === id()));
    if (concerned) void refresh();
  });
}
