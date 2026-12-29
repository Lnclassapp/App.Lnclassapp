import type { NewDictationModel } from "#contracts/teams/crm/dictations.ts"
import dictations from "#i18n/generated/teams/crm/dictations.ts"
import { scope } from "#i18n/index.ts"
import { Modal } from "#web/components/modal.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { Prefilled } from "./prefilled.tsx"
import { Dictation } from "./recorder.tsx"

const t = scope(dictations, "teams.crm.dictations.recorder")

/** « Dicter un compte rendu » : enregistrer, attendre, puis relire le formulaire pré-rempli. */
export const NewDictation = ({ schoolPublicId, prefill }: NewDictationModel) => (
  <Shell title={t(".title")}>
    <Modal title={t(".title")} id="dictation-modal" size="md" open documentTitle={t(".title")}>
      {prefill ? <Prefilled {...prefill} /> : <Dictation schoolPublicId={schoolPublicId} />}
    </Modal>
  </Shell>
)
