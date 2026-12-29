import { describe, expect, it } from "vite-plus/test";
import { z } from "zod";
import messages from "../../i18n/locales/fr.json";
import { NOTIFICATION_TYPES } from "../../shared/types/api";
import { isPushEndpoint, isUsernameValid, profileFields } from "../../shared/utils/validation";
import { safeReturnTo } from "../../server/utils/logto";

describe("validation", () => {
  it("n'accepte que les services de push connus", () => {
    expect(isPushEndpoint("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
    expect(isPushEndpoint("https://wns2-am3p.notify.windows.com/w/?token=x")).toBe(true);
    for (const url of [
      "http://fcm.googleapis.com/x",
      "https://localhost/x",
      "https://fcm.googleapis.com.evil.test/x",
      "https://evilnotify.windows.com.test/",
      "nope",
    ]) {
      expect(isPushEndpoint(url), url).toBe(false);
    }
  });
  it("refuse les pseudos réservés ou mal formés", () => {
    expect(isUsernameValid("Max_42")).toBe(true);
    for (const name of ["ab", "admin", "Search", "é_lan", "-tiret", "a".repeat(21)]) {
      expect(isUsernameValid(name), name).toBe(false);
    }
  });
  it("une mise à jour partielle ne touche pas aux champs absents", () => {
    expect(z.strictObject(profileFields).partial().parse({ discoverable: false })).toEqual({
      discoverable: false,
    });
  });
  it("ne redirige que vers une page interne", () => {
    expect(safeReturnTo("/c/abc?x=1")).toBe("/c/abc?x=1");
    for (const target of ["//evil.test", "/\\evil.test", "https://evil.test", "/api/me", null]) {
      expect(safeReturnTo(target)).toBe("/home");
    }
  });
  it("chaque type de notification a un texte et un réglage", () => {
    for (const type of NOTIFICATION_TYPES) {
      const key = type === "call_response" ? "call_response_joining" : type;
      expect(messages.notifications).toHaveProperty(key);
      expect(messages.settings.types).toHaveProperty(type);
    }
  });
});
