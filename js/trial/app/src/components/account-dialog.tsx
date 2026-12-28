import { useState } from "react"
import { useRuntime, useStudent } from "../store/context.tsx"
import { plural } from "./banners.tsx"
import { Button } from "./button.tsx"
import { Dialog } from "./dialog.tsx"
import { Icon } from "./icon.tsx"
import { useInstall } from "./install-card.tsx"

type Step = { at: "menu" } | { at: "sending" } | { at: "waiting"; copies: number }

export function AccountDialog({ onClose }: { onClose: () => void }) {
  const runtime = useRuntime()
  const student = useStudent()
  const offer = useInstall()
  const [step, setStep] = useState<Step>({ at: "menu" })

  async function leave() {
    setStep({ at: "sending" })
    const copies = await runtime.prepareSignOut()
    if (copies > 0) setStep({ at: "waiting", copies })
    else await runtime.signOut()
  }

  const run = (action: () => Promise<void>) => () => {
    action().catch((error: unknown) => {
      console.error("déconnexion impossible", error)
      setStep({ at: "menu" })
    })
  }

  if (step.at === "waiting")
    return (
      <Dialog
        title={plural(step.copies, "1 copie n'est pas encore envoyée", "%{count} copies ne sont pas encore envoyées")}
        onClose={onClose}
      >
        <p className="text-base text-ink">
          {plural(step.copies, "Elle reste", "Elles restent")} sur ce téléphone et {plural(step.copies, "partira", "partiront")} quand tu te
          reconnecteras ici.
        </p>
        <div className="space-y-2">
          <Button full onClick={onClose}>
            Rester connecté
          </Button>
          <Button variant="ghost" full onClick={run(runtime.signOut)}>
            Me déconnecter quand même
          </Button>
        </div>
      </Dialog>
    )

  return (
    <Dialog title={student.first_name} onClose={onClose}>
      <div className="space-y-2">
        {offer && (
          <Button variant="secondary" full onClick={offer.start}>
            <Icon name="download" />
            Installer Lnclass
          </Button>
        )}
        <Button variant="secondary" full disabled={step.at === "sending"} onClick={run(leave)}>
          <Icon name="signOut" />
          {step.at === "sending" ? "Envoi de tes copies…" : "Me déconnecter"}
        </Button>
        <Button variant="ghost" full onClick={onClose}>
          Fermer
        </Button>
      </div>
      {offer?.guide}
    </Dialog>
  )
}
