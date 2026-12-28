import { CRITERIA, type ExercisePack } from "@lnclass/trial-contract"
import { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { startingAnswers } from "../../lib/answers.ts"
import type { FrameSample, Gesture } from "../../measures/frames.ts"
import { measureDrag, measureScroll } from "../../measures/gestures.ts"
import { pickPack, saveFrames } from "../../measures/report.ts"
import { framesVerdict, smoothShare } from "../../measures/verdict.ts"
import { useRuntime } from "../../store/context.tsx"
import { Button } from "../button.tsx"
import { QuestionList, Sheet } from "../sheet.tsx"
import { Line, MeasureCard, Note } from "./card.tsx"

const NAMES: Record<Gesture, string> = { scroll: "Faire défiler l'exercice", drag: "Déplacer le point de la figure" }
const GESTURES: Gesture[] = ["scroll", "drag"]
const FIGURE_WAIT_MS = 10_000

const percent = (share: number) => `${(Math.floor(share * 1000) / 10).toLocaleString("fr-FR")} %`

type Props = { frames: readonly FrameSample[]; onMeasured: (samples: FrameSample[]) => void }

export function FluidityCard({ frames, onMeasured }: Props) {
  const runtime = useRuntime()
  const [pack, setPack] = useState<ExercisePack | null>(null)
  const [problem, setProblem] = useState(false)

  const start = () => {
    setProblem(false)
    pickPack(runtime).then(setPack, fail)
  }
  const fail = (error: unknown) => {
    console.error("fluidité non mesurée", error)
    setPack(null)
    setProblem(true)
    onMeasured([])
  }
  const finish = (samples: FrameSample[]) => {
    setPack(null)
    onMeasured(samples)
    saveFrames(samples).catch((error: unknown) => console.warn("mesure non gardée", error))
  }

  return (
    <MeasureCard id="measure-frames" title="Fluidité">
      {GESTURES.map((gesture) => {
        const sample = frames.find((one) => one.gesture === gesture)
        const value = sample ? `${percent(smoothShare(sample))} sur ${sample.frames} images, pire : ${Math.round(sample.worst_ms)} ms` : "—"
        return <Line key={gesture} name={NAMES[gesture]} value={value} verdict={framesVerdict(sample)} />
      })}
      <Button variant="secondary" full disabled={pack !== null} onClick={start}>
        {pack ? "Mesure en cours…" : "Tester la fluidité"}
      </Button>
      {problem && (
        <p role="alert">Mesure impossible. Ouvre d'abord la leçon de géométrie avec du réseau, garde l'écran allumé, puis réessaie.</p>
      )}
      <Note>
        L'app bouge toute seule pendant 10 secondes : ne touche pas l'écran. Il faut {CRITERIA.smooth_share * 100} % des images en moins de{" "}
        {CRITERIA.smooth_frame_ms} ms. Ton doigt n'est pas mesuré : essaie aussi à la main.
      </Note>
      {pack && createPortal(<Stage pack={pack} onDone={finish} onFail={fail} />, document.body)}
    </MeasureCard>
  )
}

const ignore = () => undefined

/** Le vrai exercice, par-dessus la page le temps de la mesure. */
function Stage({
  pack,
  onDone,
  onFail,
}: {
  pack: ExercisePack
  onDone: (samples: FrameSample[]) => void
  onFail: (error: unknown) => void
}) {
  const stage = useRef<HTMLDivElement>(null)
  // biome-ignore lint/correctness/useExhaustiveDependencies: la mesure se joue une seule fois
  useEffect(() => {
    let gone = false
    const run = async (sheet: HTMLElement) => {
      await figureReady(sheet)
      const samples = [await measureScroll(sheet), await measureDrag(sheet)]
      if (!gone) onDone(samples)
    }
    if (stage.current) run(stage.current).catch((error: unknown) => !gone && onFail(error))
    return () => {
      gone = true
    }
  }, [])
  return (
    <div ref={stage} className="exam-sheet max-sm:mx-0!">
      <Sheet kind="Mesure" title={pack.title}>
        <QuestionList pack={pack} answers={startingAnswers(pack)} onAnswer={ignore} />
      </Sheet>
    </div>
  )
}

/** La figure se charge à la demande : on attend qu'elle soit là, puis une seconde, pour ne pas mesurer son arrivée. */
async function figureReady(sheet: HTMLElement): Promise<void> {
  const until = performance.now() + FIGURE_WAIT_MS
  while (!sheet.querySelector("[data-figure-state='ready'] [data-point]")) {
    if (performance.now() > until) throw new Error("figure absente")
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  await new Promise((resolve) => setTimeout(resolve, 1_000))
}
