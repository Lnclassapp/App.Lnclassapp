import { CRITERIA, type TrialReport } from "@lnclass/trial-contract"

export type Verdict = "réussi" | "raté" | "non mesuré"
export type Criterion = { name: string; measured: string; expected: string; verdict: Verdict }

/** « Non mesuré » dès qu'il manque des mesures : trop peu d'essais ne prouve rien, ni dans un sens ni dans l'autre. */
export function judgeReport(report: TrialReport): Criterion[] {
  return [
    launchTime(report),
    smoothness(report, "scroll", "Défilement"),
    smoothness(report, "drag", "Glisser d'une figure"),
    copies(report),
  ]
}

function launchTime({ launches }: TrialReport): Criterion {
  const median = medianOf(launches.map((launch) => launch.ms))
  const offline = launches.filter((launch) => launch.offline).length
  const runs = `${launches.length} ouvertures, dont ${offline} sans réseau`
  return {
    name: "Ouverture",
    measured: median === null ? "aucune ouverture" : `${Math.round(median)} ms (${runs})`,
    expected: `médiane de ${CRITERIA.launch_median_ms} ms au plus, ${CRITERIA.launches} ouvertures`,
    verdict: median === null || launches.length < CRITERIA.launches ? "non mesuré" : verdict(median <= CRITERIA.launch_median_ms),
  }
}

function smoothness({ frames }: TrialReport, gesture: "scroll" | "drag", name: string): Criterion {
  const runs = frames.filter((run) => run.gesture === gesture)
  const total = runs.reduce((sum, run) => sum + run.frames, 0)
  const smooth = runs.reduce((sum, run) => sum + run.under_33ms, 0)
  const worst = Math.max(0, ...runs.map((run) => run.worst_ms))
  const share = smooth / total
  return {
    name,
    measured:
      total === 0
        ? "aucune image"
        : `${(Math.floor(share * 1000) / 10).toLocaleString("fr-FR")} % de ${total} images, pire : ${Math.round(worst)} ms`,
    expected: `${CRITERIA.smooth_share * 100} % sous ${CRITERIA.smooth_frame_ms} ms`,
    verdict: total === 0 ? "non mesuré" : verdict(share >= CRITERIA.smooth_share),
  }
}

function copies({ copies: { kept, on_server, lost, duplicated, waiting } }: TrialReport): Criterion {
  const failed = lost.length > CRITERIA.lost_copies || duplicated.length > 0
  return {
    name: "Copies",
    measured: `${kept} rendues, ${on_server} au serveur, ${lost.length} perdues, ${duplicated.length} en double, ${waiting} en attente`,
    expected: "0 perdue, 0 en double, 0 en attente",
    // Une copie en attente n'est ni perdue ni arrivée : on ne conclut pas.
    verdict: failed ? "raté" : kept === 0 || waiting > 0 || on_server < kept ? "non mesuré" : "réussi",
  }
}

const verdict = (passed: boolean): Verdict => (passed ? "réussi" : "raté")

function medianOf(values: number[]): number | null {
  const sorted = values.toSorted((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  const [low, high] = [sorted[sorted.length % 2 === 0 ? middle - 1 : middle], sorted[middle]]
  return low === undefined || high === undefined ? null : (low + high) / 2
}
