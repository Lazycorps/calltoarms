import { describe, expect, it } from "vite-plus/test";
import { utcToZoned, zonedToUtc } from "../../shared/utils/time";

describe("fuseaux", () => {
  it("tient compte de l'heure d'été à la date choisie", () => {
    expect(zonedToUtc("2027-01-15T21:00", "Europe/Luxembourg").toISOString()).toBe(
      "2027-01-15T20:00:00.000Z",
    );
    expect(zonedToUtc("2027-07-15T21:00", "Europe/Luxembourg").toISOString()).toBe(
      "2027-07-15T19:00:00.000Z",
    );
  });
  it("reste juste le jour du changement d'heure", () => {
    // 28 mars 2027 : passage à l'heure d'été à 2 h
    expect(zonedToUtc("2027-03-28T01:30", "Europe/Paris").toISOString()).toBe(
      "2027-03-28T00:30:00.000Z",
    );
    expect(zonedToUtc("2027-03-28T03:30", "Europe/Paris").toISOString()).toBe(
      "2027-03-28T01:30:00.000Z",
    );
  });
  it("fait l'aller-retour", () => {
    for (const zone of ["America/New_York", "Asia/Kolkata", "Pacific/Auckland"]) {
      expect(utcToZoned(zonedToUtc("2027-10-31T20:15", zone), zone)).toBe("2027-10-31T20:15");
    }
  });
});
