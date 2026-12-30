import type { ReactNode } from "react"
import { Button } from "#web/components/button.tsx"
import { ModalLink } from "#web/components/frame.tsx"
import { Icon, type IconName } from "#web/components/icon.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { cx } from "#web/lib/cx.ts"
import { closeDialog } from "#web/lib/dialog.ts"
import { useRefresh } from "#web/lib/navigation-hooks.ts"

export const REFERENTIAL_PATH = "/teams/referential"
export const TEXT_LINK = "font-medium text-brand-strong underline underline-offset-2"

/** Le bouton « Nouveau … » : la fiche s'ouvre en fenêtre. */
export const NewLink = ({ href, children }: { href: string; children: ReactNode }) => (
  <ModalLink href={href} className="ui-button ui-button-primary ui-button-md">
    <Icon name="plus" size="md" />
    {children}
  </ModalLink>
)

/** Les en-têtes d'un tableau du référentiel ; le dernier, celui des actions, est fourni par l'écran. */
export const TableHead = ({ columns, children }: { columns: readonly string[]; children: ReactNode }) => (
  <thead className="border-b border-line text-xs text-mute">
    <tr>
      {columns.map((column) => (
        <th key={column} scope="col" className="px-4 py-3 font-medium">
          {column}
        </th>
      ))}
      {children}
    </tr>
  </thead>
)

/** relative : les textes sr-only du tableau restent dans son défilement, sans élargir la page. */
export const TableFrame = ({ className, children }: { className?: string; children: ReactNode }) => (
  <div className={cx("relative", className, "overflow-x-auto rounded-card border border-line bg-white shadow-card")}>{children}</div>
)

type FormWindowProps = {
  id: string
  /** Où mène l'enregistrement quand la fenêtre est ouverte seule. */
  home: string
  form: string
  title: string
  submit: string
  cancel: string
  icon?: IconName
  children: ReactNode
}
/** La fenêtre d'une fiche du référentiel : « Annuler » et le bouton d'envoi au pied. */
export const FormWindow = ({ id, home, form, title, submit, cancel, icon, children }: FormWindowProps) => (
  <Shell title={title}>
    <Modal
      title={title}
      documentTitle={title}
      id={id}
      open
      home={home}
      footer={
        <>
          <ModalClose variant="secondary">{cancel}</ModalClose>
          <Button type="submit" form={form} icon={icon}>
            {submit}
          </Button>
        </>
      }
    >
      {children}
    </Modal>
  </Shell>
)

/** Un refus dit par sa notification (422) : la confirmation se ferme et la page montre de nouveau l'état en base. */
export function useRefusal(dialogId?: string): (result: { status: number }) => void {
  const refresh = useRefresh()
  return ({ status }) => {
    if (status !== 422) return
    if (dialogId) closeDialog(dialogId)
    void refresh()
  }
}
