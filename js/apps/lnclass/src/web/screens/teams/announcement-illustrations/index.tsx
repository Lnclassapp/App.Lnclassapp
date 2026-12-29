import { Illustration } from "@lnclass/domain/communication/entities/illustration"
import { Message } from "@lnclass/domain/communication/entities/message"
import { useState } from "react"
import type { AnnouncementIllustrationsModel } from "#contracts/teams/announcement-illustrations.ts"
import messages from "#i18n/generated/communication/messages.ts"
import texts from "#i18n/generated/teams/announcement_illustrations.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Alert } from "#web/components/alert.tsx"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import { Field } from "#web/components/field.tsx"
import { PageHeader } from "#web/components/page-header.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { announcementIllustration } from "../../communication/illustrations-helper.ts"
import { FILE_FIELD } from "../../communication/shared/file-field.ts"
import { REFERENTIAL_PATH } from "../taxonomy-parts.tsx"
import { ILLUSTRATIONS_PATH, IllustrationRow } from "./illustration.tsx"

const t = scope(texts, "teams.announcement_illustrations.index")
const label = scope(texts, "activemodel.attributes.dtos/communication/illustration_input")
const tBase = scope(messages, "communication.illustrations")
const HEADING = "mb-3 font-display text-lg font-medium"

/** `teams/announcement_illustrations/index` : ajouter un dessin SVG, ceux de l'équipe, puis les huit fournis par Lnclass. */
export const AnnouncementIllustrations = ({ model: { illustrations } }: { model: AnnouncementIllustrationsModel }) => (
  <Shell title={t(".page_title")} navKey="referential">
    <PageHeader title={t(".title")} subtitle={t(".subtitle")} back={{ label: t(".back"), href: REFERENTIAL_PATH }} />
    <div className="space-y-8">
      <Card
        title={t(".add_title")}
        icon="plus"
        footer={
          <Button type="submit" form="illustration-form" data-submits-with={t(".submitting")}>
            {t(".submit")}
          </Button>
        }
      >
        <AddForm />
      </Card>

      <section id="team_illustrations" aria-labelledby="team_illustrations_title">
        <h2 id="team_illustrations_title" className={HEADING}>
          {t(".team_title")}
        </h2>
        {illustrations.length === 0 ? (
          <EmptyState title={t(".empty")} icon="photo" />
        ) : (
          // grid-cols-1 : une colonne qui peut se réduire ; implicite, elle prendrait la largeur d'un nom sans retour à la ligne.
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {illustrations.map((illustration) => (
              <IllustrationRow key={illustration.publicId} illustration={illustration} />
            ))}
          </ul>
        )}
      </section>

      <section id="base_illustrations" aria-labelledby="base_illustrations_title">
        <h2 id="base_illustrations_title" className={HEADING}>
          {t(".base_title")}
        </h2>
        <ul className="grid grid-cols-4 gap-2">
          {Message.ILLUSTRATIONS.map((key) => (
            <li key={key} className="flex flex-col items-center gap-1 text-center text-xs font-medium">
              {announcementIllustration(key, { className: "size-12" })}
              <span>{tBase.dynamic(`.${key}`)}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  </Shell>
)

function AddForm() {
  // Comme en Rails, un ajout refusé garde le nom et revient sans son fichier.
  const [refusals, setRefusals] = useState(0)
  return (
    <ActionForm
      id="illustration-form"
      action={ILLUSTRATIONS_PATH}
      scope="illustration"
      encType="multipart/form-data"
      className="grid max-w-form gap-5"
      onFailure={({ errors }) => Object.keys(errors).length > 0 && setRefusals((count) => count + 1)}
    >
      <Alert />
      <Field name="name" label={label(".name")} maxLength={Illustration.NAME_MAX} required hint={t(".name_hint")} />
      <Field
        key={refusals}
        name="file"
        label={label(".file")}
        type="file"
        value={undefined}
        accept="image/svg+xml,.svg"
        hint={t(".file_hint")}
        className={FILE_FIELD}
      />
    </ActionForm>
  )
}
