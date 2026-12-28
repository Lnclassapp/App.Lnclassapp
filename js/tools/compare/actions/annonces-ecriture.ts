import type { Action } from "../lib/compare.ts"

const publish = { role: "teacher", method: "POST", path: "/announcements" } as const
const announcement = {
  "announcement[title]": "Contrôle jeudi",
  "announcement[body]": "Révisez la fiche.",
  "announcement[audience]": "classrooms",
  "announcement[scope]": "school",
  "announcement[school_public_id]": "EcoPaLmiers111",
}
export default [
  {
    ...publish,
    name: "brouillon pour une classe",
    form: { ...announcement, "announcement[classroom_public_ids][]": ["C3e11111111111"], commit: "draft" },
  },
  { ...publish, name: "sans titre", form: { ...announcement, "announcement[title]": "" } },
  { ...publish, name: "classe d'un autre", form: { ...announcement, "announcement[classroom_public_ids][]": ["C3eA1111111111"] } },
  { name: "retirer son annonce", role: "teacher", method: "POST", path: "/announcements/MsgCLasses1111/archive" },
] satisfies readonly Action[]
