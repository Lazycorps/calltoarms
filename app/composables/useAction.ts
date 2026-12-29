/** Message traduit d'une erreur d'API (`data.code`) */
export function useErrorText() {
  const { t, te } = useI18n();
  return (error: unknown) => {
    const code = (error as { data?: { data?: { code?: string } } }).data?.data?.code;
    return code && te(`errors.${code}`) ? t(`errors.${code}`) : t("errors.unexpected");
  };
}

/** Exécute une action du joueur : état d'attente, et message en cas d'échec */
export function useAction() {
  const toast = useToast();
  const errorText = useErrorText();
  const busy = ref(false);
  async function run(action: () => Promise<unknown>, success?: string): Promise<boolean> {
    if (busy.value) return false;
    busy.value = true;
    try {
      await action();
      if (success) toast.add({ title: success, color: "success", icon: "i-lucide-check" });
      return true;
    } catch (error) {
      toast.add({ title: errorText(error), color: "error", icon: "i-lucide-circle-alert" });
      return false;
    } finally {
      busy.value = false;
    }
  }
  return { busy, run };
}

export function useCopy() {
  const { t } = useI18n();
  const toast = useToast();
  return async (path: string) => {
    const url = new URL(path, window.location.origin).toString();
    try {
      await navigator.clipboard.writeText(url);
      toast.add({ title: t("common.copied"), color: "success", icon: "i-lucide-check" });
    } catch {
      // Presse-papiers refusé : montrer le lien pour une copie manuelle
      toast.add({ title: url, duration: 20_000 });
    }
  };
}
