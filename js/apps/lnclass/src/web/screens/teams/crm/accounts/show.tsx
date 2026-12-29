import type { ReactNode } from "react"
import type { AccountModel } from "#contracts/teams/crm/accounts.ts"
import type { AssistantsModel } from "#contracts/teams/crm/assistants.ts"
import type { ContactsModel } from "#contracts/teams/crm/contacts.ts"
import type { SchoolFollowUpsModel } from "#contracts/teams/crm/follow-ups.ts"
import type { InteractionsModel } from "#contracts/teams/crm/interactions.ts"
import type { StageModel } from "#contracts/teams/crm/stages.ts"
import type { UsageModel } from "#contracts/teams/crm/usages.ts"
import common from "#i18n/generated/teams/crm/common.ts"
import { scope } from "#i18n/index.ts"
import { Lazy } from "#web/components/lazy.tsx"
import { LoadingState } from "#web/components/states.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { AssistantsCard } from "../assistants/card.tsx"
import { Contacts } from "../contacts/index.tsx"
import { SchoolFollowUps } from "../follow-ups/school.tsx"
import { Journal } from "../interactions/index.tsx"
import { StageCard } from "../stages/show.tsx"
import { UsageCard } from "../usages/show.tsx"

const t = scope(common, "teams.crm.accounts.show")

/** Le bloc « Suivi » de la fiche d'une école. À droite d'abord : au téléphone, l'action passe avant l'historique. */
export const SchoolCrm = ({ schoolPublicId }: AccountModel) => {
  const block = <T,>(name: string, path: string, children: (model: T, reload: () => void) => ReactNode) => (
    <Lazy<T>
      id={`school_crm_${name}`}
      path={`/teams/schools/${schoolPublicId}/${path}`}
      loading={<LoadingState variant="skeleton" lines={2} />}
    >
      {children}
    </Lazy>
  )
  return (
    <section aria-labelledby="school_crm_title" className="mb-8">
      <h2 id="school_crm_title" className="mb-4 font-display text-xl font-medium">
        {t(".title")}
      </h2>
      {/* Comme en Rails, les cartes d'une colonne se touchent : ses cadres ne prennent pas de marge. */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-1">
          {block<StageModel>("stage", "stage", (model, reload) => (
            <StageCard {...model} reload={reload} />
          ))}
          {block<AssistantsModel>("assistants", "assistant", (model) => (
            <AssistantsCard {...model} />
          ))}
          {block<SchoolFollowUpsModel>("follow_ups", "follow-ups", (model, reload) => (
            <SchoolFollowUps {...model} reload={reload} />
          ))}
          {block<ContactsModel>("contacts", "contacts", (model, reload) => (
            <Contacts {...model} reload={reload} />
          ))}
        </div>
        <div className="min-w-0 lg:col-span-2 lg:col-start-1 lg:row-start-1">
          {block<UsageModel>("usage", "usage", (model, reload) => (
            <UsageCard {...model} reload={reload} />
          ))}
          {block<InteractionsModel>("journal", "interactions", (model, reload) => (
            <Journal {...model} reload={reload} />
          ))}
        </div>
      </div>
    </section>
  )
}

/** Le bloc à sa propre adresse : le lien « prochaine étape » du cockpit y mène. */
export const SchoolCrmPage = (model: AccountModel) => (
  <Shell title={null}>
    <SchoolCrm {...model} />
  </Shell>
)
