import { observable } from "../lib/observable.ts"
import { isStandalone } from "./device.ts"

type InstallEvent = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> }
const isInstallEvent = (event: Event): event is InstallEvent => "prompt" in event && "userChoice" in event

const LATER_KEY = "lnclass.install.later_until"
const LATER_MS = 3 * 24 * 60 * 60 * 1000

/** android : Chrome sait installer ; iphone : Safari veut deux gestes de l'élève. */
export type InstallOffer = "android" | "iphone" | null
export const installOffer = observable<InstallOffer>(null)

let deferred: InstallEvent | null = null

/** Safari seul sait poser l'app sur l'écran d'accueil ; Chrome et Firefox sur iPhone se présentent autrement. */
export const isIphoneSafari = (agent: string): boolean => /iPhone|iPad/.test(agent) && !/CriOS|FxiOS|EdgiOS/.test(agent)

/** Chrome n'annonce l'installation qu'une fois, parfois avant React : on écoute dès le chargement du fichier. */
export function watchInstall(): void {
  addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault()
    if (!isInstallEvent(event)) return
    deferred = event
    installOffer.set("android")
  })
  addEventListener("appinstalled", () => {
    deferred = null
    installOffer.set(null)
  })
  if (isIphoneSafari(navigator.userAgent) && !isStandalone()) installOffer.set("iphone")
}

export async function install(): Promise<void> {
  const event = deferred
  deferred = null
  // L'annonce ne sert qu'une fois ; Chrome en donnera une autre à une prochaine ouverture.
  installOffer.set(null)
  if (!event) return
  await event.prompt()
  if ((await event.userChoice).outcome === "dismissed") later()
}

/** « Plus tard » : l'invitation se tait 3 jours sur ce téléphone, comme sur le site. Le bouton de « Mon compte » reste. */
export function later(now = Date.now()): void {
  localStorage.setItem(LATER_KEY, String(now + LATER_MS))
  isQuiet.set(true)
}

export const isQuiet = observable(false)
export const readQuiet = (now = Date.now()): void => isQuiet.set(Number(localStorage.getItem(LATER_KEY)) > now)
