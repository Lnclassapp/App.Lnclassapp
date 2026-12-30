import homepage from "#i18n/generated/homepage/index.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { Modal } from "#web/components/modal.tsx"
import { cx } from "#web/lib/cx.ts"

const t = scope(homepage, "homepage.role_modal")
const PATHS = { student: "/student", teacher: "/teacher" } as const

/** « Je suis élève », « Enseignant(e) » : un geste, et l'entrée numéro d'abord (UDR-0176, UDR-0189). Pilule pleine largeur au téléphone. */
export const RoleEntry = ({ entry, variant }: { entry: keyof typeof PATHS; variant: "primary" | "secondary" }) => (
  <Button
    href={PATHS[entry]}
    id={`role-entry-${entry}-entry`}
    variant={variant}
    size="lg"
    full
    className={cx("lg:w-auto lg:rounded-ln", variant === "secondary" && "border-brand-strong!")}
  >
    {t(`.${entry}.trigger`)}
  </Button>
)

/** « Espace établissement » : un lien discret, sa fenêtre propose de se connecter ou de créer le compte. */
export const SchoolModal = () => (
  <Modal
    title={t(".school.title")}
    id="role-modal-school-entry"
    size="sm"
    trigger={t(".school.trigger")}
    triggerVariant="ghost"
    triggerSize="md"
    triggerClassName="text-brand-strong! underline underline-offset-4"
    documentTitle={t(".school.title")}
  >
    <p className="text-mute">{t(".school.lead")}</p>
    <div className="mt-5 flex flex-col gap-3">
      <Button href="/login" icon="arrow-right-end-on-rectangle" size="lg" full>
        {t(".sign_in")}
      </Button>
      <Button href="/school-staff-signup" variant="secondary" size="lg" full>
        {t(".school.sign_up")}
      </Button>
    </div>
    <p className="mt-4 text-center text-xs text-mute">{t(".school.hint")}</p>
  </Modal>
)
