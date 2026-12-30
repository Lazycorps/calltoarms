import type { CommunityCard } from "#shared/types/api";

/** Communautés du joueur, pour choisir à qui s'adresse un appel ou une session */
export function useCommunities() {
  const communities = useState<CommunityCard[]>("my-communities", () => []);
  const load = async () => {
    communities.value = await $fetch<CommunityCard[]>("/api/communities").catch(
      () => communities.value,
    );
  };
  const items = computed(() =>
    communities.value.map((item) => ({ value: item.slug, label: item.name })),
  );
  return { communities, items, load };
}
