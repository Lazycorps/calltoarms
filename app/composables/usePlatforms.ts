import type { Platform } from "#shared/types/api";

const NAMES: Record<Platform, string> = {
  steam: "Steam",
  playstation: "PlayStation",
  xbox: "Xbox",
  battlenet: "Battle.net",
  nintendo: "Nintendo",
  epic: "Epic Games",
  gog: "GOG",
  other: "",
};
const ICONS: Record<Platform, string> = {
  steam: "i-simple-icons-steam",
  playstation: "i-simple-icons-playstation",
  xbox: "i-simple-icons-xbox",
  battlenet: "i-simple-icons-battledotnet",
  nintendo: "i-simple-icons-nintendoswitch",
  epic: "i-simple-icons-epicgames",
  gog: "i-simple-icons-gogdotcom",
  other: "i-lucide-gamepad-2",
};

export function usePlatforms() {
  const { t } = useI18n();
  return {
    platformName: (platform: Platform) => NAMES[platform] || t("library.other"),
    platformIcon: (platform: Platform) => ICONS[platform],
  };
}
