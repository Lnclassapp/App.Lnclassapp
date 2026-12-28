import { CRITERIA } from "@lnclass/trial-contract"
import type { Launch } from "../../measures/launches.ts"
import { counted, launchVerdict, median } from "../../measures/verdict.ts"
import { isStandalone } from "../../pwa/device.ts"
import { Line, MeasureCard, Note } from "./card.tsx"

const seconds = (ms: number) => `${(ms / 1000).toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} s`

export function LaunchCard({ launches }: { launches: readonly Launch[] }) {
  const judged = counted(launches)
  const times = judged.map((launch) => launch.ms)
  const middle = median(times)
  const offline = judged.filter((launch) => launch.offline).length
  const missing = CRITERIA.launches - judged.length
  return (
    <MeasureCard id="measure-launch" title="Démarrage">
      <Line
        name={`Temps médian, ${seconds(CRITERIA.launch_median_ms)} au plus`}
        value={middle === null ? "—" : seconds(middle)}
        verdict={launchVerdict(times)}
      />
      {judged.length > 0 && (
        <p className="text-sm text-ink tabular-nums">
          {judged.length} sur {CRITERIA.launches}, dont {offline} sans réseau : {times.map(seconds).join(" · ")}
        </p>
      )}
      {missing > 0 && (
        <p className="text-base text-ink">
          Ferme l'app (balaie-la), puis rouvre-la : encore {missing} fois.
          {!isStandalone() && " Installe-la d'abord : c'est l'icône que l'on mesure."}
        </p>
      )}
      <Note>
        Compté depuis l'ouverture de la page jusqu'à tes leçons à l'écran. L'image de départ de Chrome, juste avant, n'est pas comptée.
      </Note>
    </MeasureCard>
  )
}
