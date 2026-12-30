import { useLaunch } from "./use-launch.ts"
import { useSession } from "./use-session.ts"
import { useSync } from "./use-sync.ts"

/** Ce que le téléphone d'un compte connecté fait sur chaque page : relire une page gardée au lancement, tenir sa clé, envoyer ses copies. */
export default function Device() {
  useLaunch()
  useSession()
  useSync()
  return null
}
