import type { PlayerCard } from "#shared/types/api";
import { ConfirmDialog, ReportDialog } from "#components";

/** Demande une confirmation avant une action difficile à annuler */
export function useConfirm() {
  const overlay = useOverlay();
  return async (message: string): Promise<boolean> => {
    const dialog = overlay.create(ConfirmDialog, { destroyOnClose: true, props: { message } });
    return Boolean(await dialog.open().result);
  };
}

export function useReport() {
  const overlay = useOverlay();
  return {
    open: (player: PlayerCard) => {
      void overlay.create(ReportDialog, { destroyOnClose: true, props: { player } }).open();
    },
  };
}
