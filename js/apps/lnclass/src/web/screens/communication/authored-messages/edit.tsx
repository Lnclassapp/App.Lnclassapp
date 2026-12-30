import type { EditAnnouncementModel } from "#contracts/communication/authored-messages.ts"
import authored from "#i18n/generated/communication/authored_messages.ts"
import { AnnouncementFormPage } from "./new.tsx"

/** `communication/authored_messages/edit` : pour son seul auteur, sans parution ni brouillon une fois publiée. */
export const EditAnnouncement = ({ model }: { model: EditAnnouncementModel }) => (
  <AnnouncementFormPage texts={authored.communication.authored_messages.edit} model={model} announcement={model.announcement} />
)
