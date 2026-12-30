import type { ReportSubject } from "#shared/utils/validation";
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
    open: (subject: ReportSubject, name: string) => {
      void overlay.create(ReportDialog, { destroyOnClose: true, props: { subject, name } }).open();
    },
  };
}
