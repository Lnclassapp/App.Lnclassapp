// La page du porteur, sur son téléphone, sans ordinateur : elle mesure, elle juge avec les critères de la feuille de route, elle envoie.
import { CRITERIA } from "@lnclass/trial-contract"
import { createFileRoute } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import { Button } from "../components/button.tsx"
import { Note } from "../components/measures/card.tsx"
import { CopiesCard } from "../components/measures/copies-card.tsx"
import { FluidityCard } from "../components/measures/fluidity-card.tsx"
import { LaunchCard } from "../components/measures/launch-card.tsx"
import { PhoneCard } from "../components/measures/phone-card.tsx"
import { Column, InnerHeader } from "../components/screen.tsx"
import type { Comparison } from "../measures/compare.ts"
import type { FrameSample } from "../measures/frames.ts"
import { type Launch, readLaunches } from "../measures/launches.ts"
import { buildReport, compareNow, readFrames } from "../measures/report.ts"
import { describeDevice, deviceId, isStandalone } from "../pwa/device.ts"
import { useRuntime, useStudent } from "../store/context.tsx"

export const Route = createFileRoute("/mesures")({ component: MeasuresScreen })

type Sending = "idle" | "sending" | "sent" | "failed"

function MeasuresScreen() {
  const runtime = useRuntime()
  const { public_id: student } = useStudent()
  const [launches, setLaunches] = useState<Launch[]>([])
  const [frames, setFrames] = useState<FrameSample[]>([])
  const [comparison, setComparison] = useState<Comparison | null>(null)
  const [sending, setSending] = useState<Sending>("idle")

  useEffect(() => {
    const read = async () => {
      const here = isStandalone()
      // Depuis l'icône ou dans un onglet, ce n'est pas le même démarrage : on ne juge que ceux d'ici.
      setLaunches((await readLaunches()).filter((launch) => launch.standalone === here))
      setFrames(await readFrames())
    }
    read().catch((error: unknown) => console.warn("mesures illisibles", error))
  }, [])

  async function compare(): Promise<Comparison> {
    try {
      const fresh = await compareNow(runtime, student)
      setComparison(fresh)
      return fresh
    } catch (error) {
      // Une vieille comparaison verte tromperait.
      setComparison(null)
      throw error
    }
  }

  async function send() {
    setSending("sending")
    try {
      await runtime.api.report(
        buildReport({ device_id: await deviceId(), device: describeDevice(), launches, frames, comparison: await compare() }),
      )
      setSending("sent")
    } catch (error) {
      console.error("rapport non envoyé", error)
      setSending("failed")
    }
  }

  return (
    <Column>
      <InnerHeader title="Mesures de l'essai" back={{ to: "/copies" }} />
      <LaunchCard launches={launches} />
      <FluidityCard frames={frames} onMeasured={setFrames} />
      <CopiesCard comparison={comparison} compare={compare} />
      <PhoneCard />
      <div className="space-y-2">
        <Button size="lg" full disabled={sending === "sending"} onClick={() => void send()}>
          {sending === "sending" ? "Envoi…" : "Envoyer le rapport"}
        </Button>
        <div id="report-status" role="status" className="text-center">
          {sending === "sent" && <p className="text-base font-medium text-success">Rapport envoyé. Merci !</p>}
          {sending === "failed" && (
            <p className="text-base font-medium text-error">Rapport non envoyé. Vérifie le réseau, puis réessaie.</p>
          )}
        </div>
        <Note>Le rapport ne dit ni ton nom ni ton numéro. Critères : {CRITERIA.launches} démarrages, aucune copie perdue.</Note>
      </div>
    </Column>
  )
}
