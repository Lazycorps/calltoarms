import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Chiffre les jetons des plateformes (AES-256-GCM). La clé reste hors de la base : une fuite de
 * la base seule ne donne accès à aucun compte.
 */
function key(): Buffer | null {
  const value = Buffer.from(process.env.PLATFORM_TOKEN_KEY ?? "", "base64");
  return value.length === 32 ? value : null;
}

export const secretsConfigured = () => key() !== null;

/** `context` lie le secret à son propriétaire : recopié sur une autre ligne, il est illisible */
export function seal(data: unknown, context: string): string {
  const secret = key();
  if (!secret) throw new Error("PLATFORM_TOKEN_KEY absente ou invalide");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secret, iv);
  cipher.setAAD(Buffer.from(context));
  const body = Buffer.concat([cipher.update(JSON.stringify(data), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64");
}

/** null si la clé a changé ou si la valeur a été altérée */
export function unseal<T>(sealed: string, context: string): T | null {
  const secret = key();
  if (!secret) return null;
  try {
    const raw = Buffer.from(sealed, "base64");
    const decipher = createDecipheriv("aes-256-gcm", secret, raw.subarray(0, 12));
    decipher.setAAD(Buffer.from(context));
    decipher.setAuthTag(raw.subarray(12, 28));
    const body = Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]);
    return JSON.parse(body.toString("utf8")) as T;
  } catch {
    return null;
  }
}
