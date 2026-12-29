import { EventEmitter } from "node:events";
import { createECDH, randomBytes } from "node:crypto";
import https from "node:https";
import { describe, expect, it, vi } from "vite-plus/test";
import { generateVAPIDKeys } from "web-push";
import { sendPush } from "../../server/utils/push";

/** Vrai chiffrement par web-push ; seul l'envoi réseau est remplacé */
function answerWith(statusCode: number) {
  return vi.spyOn(https, "request").mockImplementation(((...args: unknown[]) => {
    const callback = args.find((arg) => typeof arg === "function") as (r: EventEmitter) => void;
    const request = Object.assign(new EventEmitter(), {
      write: () => true,
      end: () => {
        const response = Object.assign(new EventEmitter(), { statusCode, headers: {} });
        callback(response);
        response.emit("end");
      },
    });
    return request;
  }) as never);
}

describe("push", () => {
  it("signe et envoie, et repère les abonnements disparus", async () => {
    const keys = generateVAPIDKeys();
    vi.stubEnv("VAPID_PUBLIC_KEY", keys.publicKey);
    vi.stubEnv("VAPID_PRIVATE_KEY", keys.privateKey);
    const browser = createECDH("prime256v1");
    const target = {
      endpoint: "https://fcm.googleapis.com/fcm/send/x",
      p256dh: browser.generateKeys("base64url"),
      auth: randomBytes(16).toString("base64url"),
    };
    const message = { title: "Calltoarms", body: "Bob t'appelle", url: "/home", tag: "x" };
    const request = answerWith(201);
    expect(await sendPush(target, message)).toBe("sent");
    expect(JSON.stringify(request.mock.calls[0])).toMatch(/"Authorization":"vapid t=/);
    answerWith(410);
    expect(await sendPush(target, message)).toBe("gone");
  });
});
