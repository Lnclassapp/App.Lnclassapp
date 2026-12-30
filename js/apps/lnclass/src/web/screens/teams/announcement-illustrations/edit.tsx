import { Illustration } from "@lnclass/domain/communication/entities/illustration"
import type { EditAnnouncementIllustrationModel } from "#contracts/teams/announcement-illustrations.ts"
import texts from "#i18n/generated/teams/announcement_illustrations.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import { Field } from "#web/components/field.tsx"
import { PageHeader } from "#web/components/page-header.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { ILLUSTRATIONS_PATH, Previews } from "./illustration.tsx"

const t = scope(texts, "teams.announcement_illustrations.edit")

/** `teams/announcement_illustrations/edit` : renommer ; le dessin ne change pas. */
export const EditAnnouncementIllustration = ({ model }: { model: EditAnnouncementIllustrationModel }) => (
  <Shell title={t(".page_title")} navKey="referential">
    <PageHeader title={t(".title")} back={{ label: t(".back"), href: ILLUSTRATIONS_PATH }} />
    <Card
      footer={
        <>
          <Button variant="ghost" href={ILLUSTRATIONS_PATH}>
            {t(".cancel")}
          </Button>
          <Button type="submit" form="illustration-form">
            {t(".submit")}
          </Button>
        </>
      }
    >
      <div className="mb-5 flex gap-1">
        <Previews drawing={model} />
      </div>
      <ActionForm
        id="illustration-form"
        action={`${ILLUSTRATIONS_PATH}/${model.publicId}`}
        method="patch"
        scope="illustration"
        values={{ name: model.name }}
        className="grid max-w-form gap-5"
      >
        <Field
          name="name"
          label={t("activemodel.attributes.dtos/communication/illustration_input.name")}
          maxLength={Illustration.NAME_MAX}
          required
          hint={t("teams.announcement_illustrations.index.name_hint")}
        />
      </ActionForm>
    </Card>
  </Shell>
)
