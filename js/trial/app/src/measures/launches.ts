import type { TrialReport } from "@lnclass/trial-contract"
import { type Db, phone } from "../lib/db.ts"

/** standalone : lancé depuis l'icône ; un onglet de Chrome ne mesure pas la même chose. */
export type Launch = TrialReport["launches"][number] & { standalone: boolean }

const KEY = "launches"
const KEPT = 30

type Meta = Pick<Db<"meta">, "get" | "put">

const isLaunch = (value: unknown): value is Launch =>
  typeof value === "object" && value !== null && "ms" in value && typeof value.ms === "number" && "standalone" in value

export async function readLaunches(db: Meta = phone): Promise<Launch[]> {
  const saved = await db.get("meta", KEY)
  return Array.isArray(saved) ? saved.filter(isLaunch) : []
}

export async function recordLaunch(launch: Launch, db: Meta = phone): Promise<void> {
  await db.put("meta", KEY, [...(await readLaunches(db)), launch].slice(-KEPT))
}

export type Navigation = { type: string; workerStart: number }

/** Un rechargement ou un retour arrière n'est pas un démarrage ; une page passée à l'arrière-plan a cessé de dessiner. */
export const isLaunchable = (navigation: Navigation | undefined, wasHidden: boolean): navigation is Navigation =>
  navigation?.type === "navigate" && !wasHidden
