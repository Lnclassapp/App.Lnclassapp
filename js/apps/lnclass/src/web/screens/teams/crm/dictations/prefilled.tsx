import type { NewDictationModel } from "#contracts/teams/crm/dictations.ts"
import dictations from "#i18n/generated/teams/crm/dictations.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { ModalClose } from "#web/components/modal.tsx"
import { InteractionForm } from "../interactions/form.tsx"

const t = scope(dictations, "teams.crm.dictations.prefilled")

/** « Noter un échange » rempli par la dictée ; rien n'est enregistré avant « Noter l'échange ». */
export const Prefilled = ({ generationPublicId, structured, form }: NonNullable<NewDictationModel["prefill"]>) => (
  <div id={`dictation_prefill_${generationPublicId}`} data-prefilled="">
    {structured ? (
      <p role="status" className="mb-4 rounded-ln bg-info-soft px-4 py-3 text-sm text-info">
        {t(".prefilled")}
      </p>
    ) : (
      <p role="status" className="mb-4 rounded-ln bg-warning-soft px-4 py-3 text-sm text-warning">
        {t(".fallback")}
      </p>
    )}
    <InteractionForm {...form} />
    <div className="mt-5 flex flex-col-reverse gap-3 border-t border-line pt-4 sm:flex-row sm:justify-end">
      <ModalClose variant="secondary">{t(".cancel")}</ModalClose>
      <Button type="submit" form="interaction-form" icon="pencil-square">
        {t(".submit")}
      </Button>
    </div>
  </div>
)
