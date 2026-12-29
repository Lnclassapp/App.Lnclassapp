import { ButtonTo } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import { Icon } from "#web/components/icon.tsx"

type Props = {
  publicId: string
  label: string
  aria: string
  variant?: "primary" | "secondary"
  /** Une copie en cours se reprend par son lien. */
  sessionId?: string | null
}

/** L'unique bouton d'une carte qui mène à un exercice : « Commencer » ou « Reprendre », sur toute la largeur. */
export const Start = ({ publicId, label, aria, variant = "primary", sessionId = null }: Props) =>
  sessionId ? (
    <Button href={`/sessions/${sessionId}`} variant={variant} full icon="arrow-path" aria-label={aria} className="mt-1">
      {label}
    </Button>
  ) : (
    <ButtonTo
      action={`/exercises/${publicId}/sessions`}
      form={{ className: "block w-full" }}
      className={`ui-button ui-button-md ui-button-${variant} mt-1 w-full`}
      aria-label={aria}
    >
      <Icon name="play" size="sm" />
      {label}
    </ButtonTo>
  )
