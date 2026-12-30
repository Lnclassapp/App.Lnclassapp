import { CRITERIA, type TrialReport } from "@lnclass/trial-contract"

export type FrameSample = TrialReport["frames"][number]
export type Gesture = FrameSample["gesture"]

/** En dessous, un geste trop court dirait « fluide » par hasard. À 60 images par seconde : 2 secondes. */
export const MIN_FRAMES = 120

export function summarize(gesture: Gesture, times: readonly number[]): FrameSample {
  const intervals = times.slice(1).map((time, index) => time - (times[index] ?? time))
  return {
    gesture,
    frames: intervals.length,
    under_33ms: intervals.filter((interval) => interval < CRITERIA.smooth_frame_ms).length,
    worst_ms: Math.round(Math.max(0, ...intervals) * 10) / 10,
  }
}

type Clock = { requestFrame: (run: (time: number) => void) => void; hidden: () => boolean }
const browserClock: Clock = { requestFrame: (run) => requestAnimationFrame(run), hidden: () => document.visibilityState === "hidden" }

export class Interrupted extends Error {}

/**
 * Joue un geste image par image pendant `duration` ms et note l'heure de chaque image.
 * Rien n'est écarté, pas même la pire image. Seule exception : l'écran éteint ou l'app quittée, où le téléphone ne dessine plus ;
 * la mesure entière est alors jetée, pas seulement ses images lentes.
 */
export function recordFrames(
  gesture: Gesture,
  duration: number,
  step: (progress: number) => void,
  clock = browserClock,
): Promise<FrameSample> {
  return new Promise((resolve, reject) => {
    const times: number[] = []
    const frame = (time: number) => {
      if (clock.hidden()) return reject(new Interrupted("écran éteint ou app quittée pendant la mesure"))
      times.push(time)
      const progress = (time - (times[0] ?? time)) / duration
      if (progress >= 1) return resolve(summarize(gesture, times))
      try {
        step(progress)
      } catch (error) {
        return reject(error)
      }
      clock.requestFrame(frame)
    }
    clock.requestFrame(frame)
  })
}
