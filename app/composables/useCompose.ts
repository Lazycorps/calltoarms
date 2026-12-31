import type { GameCard } from "#shared/types/api";

interface ComposeOptions {
  game?: GameCard | null;
  friendIds?: string[];
  /** Communauté à appeler (son adresse) */
  community?: string;
}
interface ComposeState {
  open: boolean;
  /** Appel immédiat, ou session à une date */
  mode: "now" | "later";
  game: GameCard | null;
  friendIds: string[];
  community: string | null;
  /** Jour civil déjà choisi */
  day: string | null;
}

/** Fenêtre pour lancer un appel ou planifier une session, ouverte depuis n'importe quel écran */
export function useCompose() {
  const state = useState<ComposeState>("compose-call", () => ({
    open: false,
    mode: "now",
    game: null,
    friendIds: [],
    community: null,
    day: null,
  }));
  const show = (mode: ComposeState["mode"], options: ComposeOptions, day?: string) => {
    state.value = {
      open: true,
      mode,
      game: options.game ?? null,
      friendIds: options.friendIds ?? [],
      community: options.community ?? null,
      day: day ?? null,
    };
  };
  return {
    state,
    start: (options: ComposeOptions = {}) => show("now", options),
    plan: (options: ComposeOptions & { day?: string } = {}) => show("later", options, options.day),
  };
}
