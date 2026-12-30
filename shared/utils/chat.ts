/** Limites du chat, réglées ici seulement */
export const CHAT_LIMITS = { message: 2000, channels: 20, channelName: 30, page: 50, mentions: 20 };

/** Réactions proposées */
export const REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🔥", "🎮", "👀"] as const;

export type Segment =
  | { type: "text" | "mention"; text: string }
  | { type: "link"; text: string; href: string };

const MENTION = String.raw`(?<![\w@./-])@[a-zA-Z0-9][a-zA-Z0-9_-]{2,19}(?![\w-])`;
const LINK = String.raw`https?:\/\/[^\s<>"]+`;

/** Pseudos cités, en minuscules et sans doublon. Une adresse web n'en contient jamais. */
export function findMentions(content: string): string[] {
  const names = [...content.matchAll(new RegExp(`${LINK}|${MENTION}`, "g"))]
    .filter(([match]) => match.startsWith("@"))
    .map(([match]) => match.slice(1).toLowerCase());
  return [...new Set(names)].slice(0, CHAT_LIMITS.mentions);
}

/**
 * Découpe un message pour l'afficher sans jamais produire de HTML. Seuls les liens http(s)
 * deviennent cliquables, et seuls les pseudos de `mentioned` sont mis en valeur.
 */
export function splitMessage(content: string, mentioned: string[]): Segment[] {
  const known = new Set(mentioned.map((name) => name.toLowerCase()));
  const segments: Segment[] = [];
  const text = (value: string) => {
    if (!value) return;
    const last = segments.at(-1);
    if (last?.type === "text") last.text += value;
    else segments.push({ type: "text", text: value });
  };
  let position = 0;
  for (const match of content.matchAll(new RegExp(`${LINK}|${MENTION}`, "g"))) {
    text(content.slice(position, match.index));
    position = match.index + match[0].length;
    if (match[0].startsWith("@")) {
      if (known.has(match[0].slice(1).toLowerCase()))
        segments.push({ type: "mention", text: match[0] });
      else text(match[0]);
      continue;
    }
    // La ponctuation qui termine la phrase ne fait pas partie de l'adresse
    const link = trimLink(match[0]);
    if (URL.canParse(link)) {
      segments.push({ type: "link", text: link, href: new URL(link).href });
      text(match[0].slice(link.length));
    } else text(match[0]);
  }
  text(content.slice(position));
  return segments;
}

function trimLink(value: string): string {
  let link = value;
  for (;;) {
    const next = link.replace(/[.,;:!?'»]+$/, "");
    // Une parenthèse finale n'est gardée que si elle est ouverte dans l'adresse
    const closed =
      next.endsWith(")") && next.split(")").length > next.split("(").length
        ? next.slice(0, -1)
        : next;
    if (closed === link) return link;
    link = closed;
  }
}
