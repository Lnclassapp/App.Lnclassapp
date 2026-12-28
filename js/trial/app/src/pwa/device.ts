import type { TrialReport } from "@lnclass/trial-contract"
import { phone } from "../lib/db.ts"

const KEY = "device-id"

/** Tiré au sort : il range les rapports d'un même téléphone et ne dit rien de l'élève. */
export async function deviceId(): Promise<string> {
  const saved = await phone.get("meta", KEY)
  if (typeof saved === "string") return saved
  const id = crypto.randomUUID()
  await phone.put("meta", KEY, id)
  return id
}

export const isStandalone = (): boolean =>
  matchMedia("(display-mode: standalone)").matches || ("standalone" in navigator && navigator.standalone === true)

export function describeDevice(): TrialReport["device"] {
  const memory = "deviceMemory" in navigator ? navigator.deviceMemory : null
  return {
    user_agent: navigator.userAgent,
    memory_gb: typeof memory === "number" ? memory : null,
    cores: navigator.hardwareConcurrency || null,
    screen: `${screen.width}x${screen.height}@${devicePixelRatio}`,
    standalone: isStandalone(),
  }
}

/** null : le navigateur ne sait pas dire. Un refus n'empêche rien : Android peut alors effacer l'app si la place manque. */
export const isPersisted = async (): Promise<boolean | null> => (navigator.storage?.persisted ? navigator.storage.persisted() : null)

/** Demandé une fois la première copie rendue, ou l'app installée : Chrome accorde alors plus volontiers. Aucune fenêtre ne s'ouvre. */
export async function askToPersist(): Promise<void> {
  if ((await isPersisted()) === false) await navigator.storage.persist()
}
