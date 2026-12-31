import type { LinkedPlatform } from "../../shared/types/api";
import { battlenet } from "./battlenet";
import { playstation } from "./playstation";
import { steam } from "./steam";
import type { PlatformConnector } from "./types";
import { xbox } from "./xbox";

const CONNECTORS: Partial<Record<LinkedPlatform, PlatformConnector>> = {
  steam,
  playstation,
  xbox,
  battlenet,
};

export const connectorFor = (platform: LinkedPlatform) => CONNECTORS[platform] ?? null;

/** Plateformes dont les clés sont en place sur ce serveur */
export const availablePlatforms = (): LinkedPlatform[] =>
  Object.values(CONNECTORS)
    .filter((connector) => connector.configured())
    .map((connector) => connector.platform);
