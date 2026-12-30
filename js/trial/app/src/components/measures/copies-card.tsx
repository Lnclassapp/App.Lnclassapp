import { useEffect, useState } from "react"
import type { Comparison } from "../../measures/compare.ts"
import { pickPack } from "../../measures/report.ts"
import { COPIES_PER_RUN, handInTen } from "../../measures/ten-copies.ts"
import { copiesVerdict, MIN_COPIES } from "../../measures/verdict.ts"
import { useRuntime } from "../../store/context.tsx"
import { storageReason } from "../../store/exercise.ts"
import { plural, STORAGE_TEXTS } from "../banners.tsx"
import { Button } from "../button.tsx"
import { Line, MeasureCard, Note } from "./card.tsx"

export function CopiesCard({ comparison, compare }: { comparison: Comparison | null; compare: () => Promise<Comparison> }) {
  const runtime = useRuntime()
  const [done, setDone] = useState<number | null>(null)
  const [checking, setChecking] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  async function check() {
    setChecking(true)
    try {
      await compare()
      setProblem(null)
    } catch (error) {
      console.warn("comparaison impossible", error)
      setProblem("Comparaison impossible sans le serveur. Remets le réseau, puis touche « Vérifier mes copies ».")
    } finally {
      setChecking(false)
    }
  }

  async function handIn() {
    setProblem(null)
    setDone(0)
    try {
      await handInTen(runtime, await pickPack(runtime), setDone)
    } catch (error) {
      console.error("copies de l'essai arrêtées", error)
      setDone(null)
      return setProblem(`Copie non gardée : l'essai s'arrête. ${STORAGE_TEXTS[storageReason(error)]}`)
    }
    setDone(null)
    await check()
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: une comparaison à l'ouverture de la page
  useEffect(() => void check(), [])

  const busy = done !== null || checking
  return (
    <MeasureCard id="measure-copies" title="Copies">
      <Line
        name={`Copies perdues, sur ${comparison?.kept ?? 0} rendues`}
        value={comparison ? String(comparison.lost.length) : "—"}
        verdict={copiesVerdict(comparison)}
      />
      {comparison && (
        <p className="text-sm text-ink tabular-nums">
          Au serveur : {comparison.on_server} · En double : {comparison.duplicated.length} · En attente : {comparison.waiting}
          {comparison.interrupted > 0 && ` · Coupées avant d'être rendues : ${comparison.interrupted}`}
        </p>
      )}
      <div className="space-y-2">
        <Button variant="secondary" full disabled={busy} onClick={() => void handIn()}>
          {done === null
            ? `Rendre ${COPIES_PER_RUN} copies`
            : `${plural(done, "1 copie rendue", "%{count} copies rendues")} sur ${COPIES_PER_RUN}…`}
        </Button>
        <Button variant="ghost" full disabled={busy} onClick={() => void check()}>
          {checking ? "Vérification…" : "Vérifier mes copies"}
        </Button>
      </div>
      {problem && (
        <p role="alert" className="text-base font-medium text-warning">
          {problem}
        </p>
      )}
      <Note>
        Essaie aussi en mode avion, et ferme l'app au milieu : à son retour, aucune copie rendue ne doit manquer. Il en faut {MIN_COPIES} au
        moins. Une copie refusée par le serveur compte comme perdue.
      </Note>
    </MeasureCard>
  )
}
