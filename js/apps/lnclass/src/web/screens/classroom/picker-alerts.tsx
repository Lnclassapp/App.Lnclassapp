import { toSentence } from "#i18n/index.ts"
import type { Errors } from "#web/lib/api.ts"
import { SignupLinkInvalid, SignupRefusal } from "./signup-parts.tsx"

/** Le lien de classe qui ne marche plus, puis la raison d'un refus (classe complète, retiré, débit…), qui prend le focus. */
export const PickerAlerts = ({ linkInvalid, errors, refusalId }: { linkInvalid: string | false; errors: Errors; refusalId: string }) => (
  <>
    {linkInvalid !== false && <SignupLinkInvalid id="classroom-link-invalid">{linkInvalid}</SignupLinkInvalid>}
    {errors.base && errors.base.length > 0 && (
      <SignupRefusal id={refusalId} focused>
        {toSentence(errors.base)}
      </SignupRefusal>
    )}
  </>
)
