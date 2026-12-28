import { useState } from "react"
import { useObservable } from "../lib/observable.ts"
import { install, installOffer, isQuiet, later } from "../pwa/install.ts"
import { Button } from "./button.tsx"
import { Dialog } from "./dialog.tsx"
import { Icon } from "./icon.tsx"

/** Installer depuis l'app : la fenêtre de Chrome sur Android, le mode d'emploi sur iPhone. null : déjà installée, ou impossible ici. */
export function useInstall() {
  const offer = useObservable(installOffer, null)
  const [guided, setGuided] = useState(false)
  if (!offer) return null
  return {
    start: () =>
      offer === "iphone" ? setGuided(true) : void install().catch((error: unknown) => console.warn("installation impossible", error)),
    guide: guided && <IphoneGuide onClose={() => setGuided(false)} />,
  }
}

function IphoneGuide({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="Installer Lnclass" onClose={onClose}>
      <ol className="space-y-3 text-base text-ink">
        <li className="flex items-center gap-3">
          <Icon name="share" className="size-6 text-brand-strong" />
          <span>1. Touche « Partager » en bas de Safari.</span>
        </li>
        <li className="flex items-center gap-3">
          <Icon name="plus" className="size-6 text-brand-strong" />
          <span>2. Choisis « Sur l'écran d'accueil ».</span>
        </li>
      </ol>
      <form method="dialog">
        <Button type="submit" variant="secondary" full>
          J'ai compris
        </Button>
      </form>
    </Dialog>
  )
}

export function InstallCard() {
  const offer = useInstall()
  const quiet = useObservable(isQuiet, true)
  if (!offer || quiet) return offer?.guide || null
  return (
    <section id="install-card" aria-label="Installer Lnclass" className="rounded-card bg-white p-4 lg:hidden">
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-ln bg-brand-soft text-brand-strong">
          <Icon name="download" className="size-6" />
        </span>
        <div className="min-w-0">
          <h2 className="font-medium text-ink">Installer Lnclass</h2>
          <p className="text-sm text-mute">Ouvre tes leçons d'un geste, même sans réseau.</p>
        </div>
      </div>
      <div className="mt-3 flex gap-2">
        <Button variant="ghost" full onClick={() => later()}>
          Plus tard
        </Button>
        <Button full onClick={offer.start}>
          Installer
        </Button>
      </div>
      {offer.guide}
    </section>
  )
}
