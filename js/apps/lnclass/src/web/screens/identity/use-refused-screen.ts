import { useEffect, useState } from "react"
import { focusFirst } from "#web/lib/dialog.ts"

const isScreenModel = <M extends { stage: string }>(data: unknown): data is M =>
  typeof data === "object" && data !== null && "stage" in data && "errors" in data

/**
 * `render :new, status: 422` : le serveur rend l'écran entier avec son refus, parfois à une autre étape. Cet écran remplace celui de
 * l'adresse jusqu'à la prochaine visite. `version` change à chaque refus : les champs repartent du serveur.
 */
export function useRefusedScreen<M extends { stage: string }>(loaded: M) {
  const [refusal, setRefusal] = useState<{ from: M; model: M; version: number } | null>(null)
  const current = refusal?.from === loaded ? refusal : null
  const onFailure = ({ data }: { data: unknown }): void => {
    if (isScreenModel<M>(data)) setRefusal((before) => ({ from: loaded, model: data, version: (before?.version ?? 0) + 1 }))
  }
  useEffect(() => {
    if (current) focusFirst(document.body)
  }, [current])
  return { model: current?.model ?? loaded, version: current?.version ?? 0, onFailure }
}
