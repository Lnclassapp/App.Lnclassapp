import type { ExercisePack, TrialReport } from "@lnclass/trial-contract"
import { type Db, phone } from "../lib/db.ts"
import type { Runtime } from "../store/runtime.ts"
import { type Comparison, compareCopies } from "./compare.ts"
import type { FrameSample } from "./frames.ts"
import type { Launch } from "./launches.ts"
import { counted } from "./verdict.ts"

const FRAMES = "frames"
type Meta = Pick<Db<"meta">, "get" | "put">

const isSample = (value: unknown): value is FrameSample =>
  typeof value === "object" && value !== null && "gesture" in value && "under_33ms" in value

/** Le dernier test de fluidité, relu à la prochaine ouverture. */
export async function readFrames(db: Meta = phone): Promise<FrameSample[]> {
  const saved = await db.get("meta", FRAMES)
  return Array.isArray(saved) ? saved.filter(isSample) : []
}
export const saveFrames = (samples: readonly FrameSample[], db: Meta = phone): Promise<void> => db.put("meta", FRAMES, samples)

/** L'ordre compte : voir compareCopies. */
export async function compareNow(runtime: Pick<Runtime, "flush" | "journal" | "listCopies" | "api">, student: string): Promise<Comparison> {
  await runtime.flush()
  const journal = await runtime.journal.list(student)
  const kept = await runtime.listCopies()
  const { copies } = await runtime.api.copies()
  return compareCopies(journal, kept, copies)
}

export type PackSource = Pick<Runtime, "source">

/** Un exercice pour les mesures : celui qui a une figure à déplacer s'il est là, sinon le premier. Le téléphone d'abord, le réseau s'il manque. */
export async function pickPack({ source }: PackSource): Promise<ExercisePack> {
  const home = (await source("home", "").read()) ?? (await source("home", "").fetch())
  const packs: ExercisePack[] = []
  for (const { exercise_public_id: id } of home.lessons) {
    const wanted = source("pack", id)
    const pack = (await wanted.read()) ?? (await wanted.fetch().catch(() => null))
    if (!pack) continue
    if (hasHandle(pack)) return pack
    packs.push(pack)
  }
  if (!packs[0]) throw new Error("aucun exercice sur ce téléphone")
  return packs[0]
}

export const hasHandle = (pack: ExercisePack): boolean =>
  pack.questions.some(({ figure }) => {
    const points = figure?.spec["points"]
    return Array.isArray(points) && points.some((point: { draggable?: unknown }) => point.draggable === true)
  })

type Parts = {
  device_id: string
  device: TrialReport["device"]
  launches: readonly Launch[]
  frames: FrameSample[]
  comparison: Comparison
  now?: Date
}

/** Les mêmes chiffres que l'écran : les démarrages jugés, pas les plus anciens. */
export function buildReport({ device_id, device, launches, frames, comparison, now = new Date() }: Parts): TrialReport {
  const { kept, on_server, lost, duplicated, waiting } = comparison
  return {
    device_id,
    taken_at: now.toISOString(),
    device,
    launches: counted(launches).map(({ ms, offline, from_worker, at }) => ({ ms, offline, from_worker, at })),
    frames,
    copies: { kept, on_server, lost, duplicated, waiting },
  }
}
