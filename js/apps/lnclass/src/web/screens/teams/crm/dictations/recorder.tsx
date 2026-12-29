import { SubmitDictation } from "@lnclass/domain/crm/use-cases/submit-dictation"
import { useState } from "react"
import type { DictationReply } from "#contracts/teams/crm/dictations.ts"
import type { GenerationModel } from "#contracts/teams/crm/generations.ts"
import dictations from "#i18n/generated/teams/crm/dictations.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { ModalLink } from "#web/components/frame.tsx"
import { Icon } from "#web/components/icon.tsx"
import { VoiceRecorder } from "#web/components/voice-recorder.tsx"
import { Generation } from "../generations/generation.tsx"
import { Ready } from "./ready.tsx"

const t = scope(dictations, "teams.crm.dictations.recorder")
const TEXTS = {
  hint: t(".hint"),
  start: t(".start"),
  max: t(".max", { max: "3:00" }),
  stop: t(".stop"),
  send: t(".send"),
  sending: t(".sending"),
  retry: t(".retry"),
  fallback: t(".fallback"),
  denied: t(".denied"),
  tooBig: t(".errors.too_large"),
  unsupported: t(".errors.unsupported_type"),
}

/** L'enregistreur, puis l'écoute par l'assistant ; « Réessayer » ramène l'enregistreur. */
export function Dictation({ schoolPublicId }: { schoolPublicId: string }) {
  const [generation, setGeneration] = useState<GenerationModel | null>(null)
  // Un enregistrement refusé ne se renvoie pas : l'enregistreur repart de zéro, avec le message.
  const [attempt, setAttempt] = useState(0)
  const received = (reply: DictationReply) => {
    setGeneration(reply.generation)
    return false
  }
  return (
    <div className="ui-dictation space-y-4">
      {generation ? (
        <Generation generation={generation} onRetry={() => setGeneration(null)}>
          {({ kind, ready }) => kind === "dictation" && ready && <Ready {...ready} />}
        </Generation>
      ) : (
        <ActionForm<DictationReply>
          action={`/teams/schools/${schoolPublicId}/dictation`}
          id="dictation-form"
          className="space-y-4"
          onSuccess={received}
          onFailure={({ errors }) => errors.audio && setAttempt(attempt + 1)}
        >
          {({ errors }) => (
            <VoiceRecorder
              key={attempt}
              maxSeconds={180}
              maxBytes={SubmitDictation.MAX_BYTES}
              error={errors.audio?.[0] ?? null}
              texts={TEXTS}
            />
          )}
        </ActionForm>
      )}
      {/* Rien d'enregistré par l'assistant : l'échange se note aussi sans dictée ; caché quand le formulaire pré-rempli est là. */}
      <div data-hide-if-prefilled="">
        <ModalLink href={`/teams/schools/${schoolPublicId}/interactions/new`} className="ui-button ui-button-ghost ui-button-sm">
          <Icon name="pencil-square" size="sm" />
          {t(".manual")}
        </ModalLink>
      </div>
    </div>
  )
}
