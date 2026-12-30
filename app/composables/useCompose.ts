import type { GameCard } from "#shared/types/api";

interface ComposeState {
  open: boolean;
  game: GameCard | null;
  friendId: string | null;
  /** Communauté à appeler (son adresse) */
  community: string | null;
}

/** Fenêtre « Lancer un appel », ouverte depuis n'importe quel écran */
export function useCompose() {
  const state = useState<ComposeState>("compose-call", () => ({
    open: false,
    game: null,
    friendId: null,
    community: null,
  }));
  return {
    state,
    start: (options: { game?: GameCard; friendId?: string; community?: string } = {}) => {
      state.value = {
        open: true,
        game: options.game ?? null,
        friendId: options.friendId ?? null,
        community: options.community ?? null,
      };
    },
  };
}
