// ⚡ FRONT · offline-launch — au lancement de l'app (« ?source=app »), retire le paramètre de l'adresse ; une page gardée servie au lancement se recharge au serveur
// Rôle : meta lnclass-launch-served (posée par le programme d'arrière-plan) → visite Turbo de la même adresse, avec « source=app », en remplacement : le serveur date l'ouverture et la page fraîche remplace la gardée, sans écran blanc
// ADR  : hors-connexion (amendement demarrage-app), 0082 (§4.3)
import { Controller } from "../controller_base.js"

const LAUNCH_PARAM = "source"
const LAUNCH_SOURCE = "app"
const LAUNCH_SERVED = 'meta[name="lnclass-launch-served"]'

export default class extends Controller {
  connect() {
    const location = globalThis.location
    if (!location) return

    const url = new URL(location.href)
    if (url.searchParams.get(LAUNCH_PARAM) !== LAUNCH_SOURCE) return

    const launched = url.href
    url.searchParams.delete(LAUNCH_PARAM)
    // Un partage ou un rechargement de l'accueil ne compte pas une ouverture de plus.
    globalThis.history?.replaceState(globalThis.history.state, "", url.href)
    if (document.querySelector(LAUNCH_SERVED)) this.refresh(launched)
  }

  // La page gardée reste à l'écran le temps de la visite ; hors ligne, le programme rend la gardée avec le bandeau « Hors ligne ».
  refresh(launched) {
    const turbo = globalThis.Turbo
    if (turbo?.visit) return turbo.visit(launched, { action: "replace" })

    globalThis.location.replace(launched)
  }
}
