import { Link, useLocation } from "@tanstack/react-router"
import type { StorageFailure } from "../lib/db.ts"
import { useObservable } from "../lib/observable.ts"
import { applyUpdate, updateReady } from "../pwa/updates.ts"
import { useRuntime, useSession } from "../store/context.tsx"
import { Icon } from "./icon.tsx"

export const plural = (count: number, one: string, many: string): string => (count === 1 ? one : many.replace("%{count}", String(count)))

export const STORAGE_TEXTS: Record<StorageFailure, string> = {
  full: "Ton téléphone n'a plus de place : libères-en un peu avant de faire une copie.",
  blocked: "Lnclass est ouvert ailleurs dans une ancienne version. Ferme les autres onglets, puis rouvre l'app.",
  outdated: "Cette page est trop ancienne. Ferme l'app, puis rouvre-la.",
  unavailable: "Ton téléphone ne peut pas garder tes copies. Quitte la navigation privée, puis réessaie.",
}

const BAND = "flex items-center justify-center gap-3 px-gutter py-2 text-center text-sm font-medium"

export function Banners() {
  const runtime = useRuntime()
  const session = useSession()
  const working = useLocation({ select: ({ pathname }) => pathname.startsWith("/exercices/") })
  const connected = useObservable(runtime.online, true)
  const storage = useObservable(runtime.storage, null)
  const update = useObservable(updateReady, false)
  const waiting = useObservable(runtime.copies, []).filter((copy) => copy.status === "pending").length

  return (
    <div role="status" aria-live="polite">
      {!connected && (
        <p id="offline-banner" className={`${BAND} bg-ink text-white`}>
          <Icon name="offline" className="size-4" />
          <span>
            Hors ligne.{waiting > 0 && ` ${plural(waiting, "1 copie partira", "%{count} copies partiront")} au retour du réseau.`}
          </span>
        </p>
      )}
      {storage && (
        <p id="storage-banner" className={`${BAND} bg-warning-soft text-warning`}>
          {STORAGE_TEXTS[storage]}
        </p>
      )}
      {session.status === "signed-in" && session.expired && (
        <p id="expired-banner" className={`${BAND} bg-warning-soft text-warning`}>
          <span>
            Ta connexion a expiré. Tes copies sont gardées.{" "}
            <Link to="/connexion" className="underline underline-offset-4">
              Me reconnecter
            </Link>
          </span>
        </p>
      )}
      {/* Jamais pendant un exercice : la mise à jour attend, et s'applique au plus tard au prochain lancement. */}
      {update && !working && (
        <p id="update-banner" className={`${BAND} bg-info-soft py-0 text-info`}>
          <span>Nouvelle version prête.</span>
          <button type="button" onClick={applyUpdate} className="min-h-tap underline underline-offset-4">
            Mettre à jour
          </button>
        </p>
      )}
    </div>
  )
}
