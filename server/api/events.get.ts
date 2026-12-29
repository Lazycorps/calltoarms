import { createEventStream } from "h3";
import { defineApi } from "~~/server/utils/api";
import { subscribe } from "~~/server/utils/realtime";
import { getSessionUser, touchLastSeen } from "~~/server/utils/services/userService";

const HEARTBEAT_MS = 25_000;

/** Flux SSE du joueur : signale ce qui a changé, sans transporter de données */
export default defineApi(({ event, user }) => {
  setHeader(event, "X-Accel-Buffering", "no");
  const stream = createEventStream(event);
  const unsubscribe = subscribe(user.id, (message) => {
    void stream.push(JSON.stringify(message));
  });
  const heartbeat = setInterval(async () => {
    // Session révoquée ou compte suspendu : le flux ouvert doit s'arrêter aussi
    const current = await getSessionUser(user.id, user.sessionEpoch).catch(() => user);
    if (!current) return await stream.close();
    await stream.push({ event: "ping", data: "" });
    await touchLastSeen(current).catch(() => {});
  }, HEARTBEAT_MS);
  stream.onClosed(() => {
    clearInterval(heartbeat);
    unsubscribe();
  });
  void stream.push({ event: "ping", data: "" });
  return stream.send();
});
