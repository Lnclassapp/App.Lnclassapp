import type { ExercisePack } from "@lnclass/trial-contract"
import { readyMadeAnswers } from "../lib/answers.ts"
import type { Runtime } from "../store/runtime.ts"

export const COPIES_PER_RUN = 10
/** Le temps de tuer l'app entre deux copies : c'est là que l'essai est intéressant. */
const PAUSE_MS = 500

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** De vraies copies, par le même chemin que l'élève. S'arrête à la première que le téléphone ne garde pas. */
export async function handInTen(
  runtime: Pick<Runtime, "handIn">,
  pack: ExercisePack,
  onDone: (count: number) => void,
  pause = PAUSE_MS,
): Promise<void> {
  for (let count = 1; count <= COPIES_PER_RUN; count++) {
    await runtime.handIn({
      pack,
      answers: readyMadeAnswers(pack),
      started_at: new Date().toISOString(),
      client_copy_id: crypto.randomUUID(),
    })
    onDone(count)
    if (count < COPIES_PER_RUN) await wait(pause)
  }
}
