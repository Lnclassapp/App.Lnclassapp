import type { NewDictationModel } from "#contracts/teams/crm/dictations.ts"
import type { DictationReady } from "#contracts/teams/crm/generations.ts"
import dictations from "#i18n/generated/teams/crm/dictations.ts"
import { scope } from "#i18n/index.ts"
import { useModel } from "#web/components/lazy.tsx"
import { ErrorState, LoadingState } from "#web/components/states.tsx"
import { Prefilled } from "./prefilled.tsx"

const t = scope(dictations, "teams.crm.dictations.ready")

/** La dictée est écoutée : le formulaire pré-rempli se lit à son adresse. */
export function Ready({ prefillPath }: DictationReady) {
  const { data, status, reload } = useModel<NewDictationModel>(prefillPath)
  if (data?.prefill) return <Prefilled {...data.prefill} />
  if (status !== null) return <ErrorState onRetry={reload} />
  return <LoadingState label={t(".loading")} variant="skeleton" lines={3} />
}
