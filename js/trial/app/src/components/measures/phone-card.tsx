import { useEffect, useState } from "react"
import { describeDevice, isPersisted } from "../../pwa/device.ts"
import { workerVersion } from "../../pwa/updates.ts"
import { Line, MeasureCard } from "./card.tsx"

type Facts = { memory: number | null; standalone: boolean; persisted: boolean | null; worker: string | null }

export function PhoneCard() {
  const [facts, setFacts] = useState<Facts | null>(null)
  useEffect(() => {
    const read = async () => {
      const { memory_gb, standalone } = describeDevice()
      const [persisted, worker] = await Promise.all([isPersisted(), workerVersion()])
      setFacts({ memory: memory_gb, standalone, persisted, worker })
    }
    read().catch((error: unknown) => console.warn("téléphone illisible", error))
  }, [])
  if (!facts) return null
  return (
    <MeasureCard id="measure-phone" title="Ce téléphone">
      <Line name="Mémoire annoncée par Chrome" value={facts.memory === null ? "Inconnue" : `${facts.memory.toLocaleString("fr-FR")} Go`} />
      <Line name="Ouverte depuis" value={facts.standalone ? "l'icône de l'app" : "un onglet du navigateur"} />
      <Line
        name="Copies protégées si la place manque"
        value={facts.persisted === null ? "Inconnu" : facts.persisted ? "Oui" : "Pas encore promis par Chrome"}
      />
      <Line name="Version" value={`${__APP_VERSION__} · ${facts.worker ?? "sans réseau : pas encore prête"}`} />
    </MeasureCard>
  )
}
