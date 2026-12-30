import { readFileSync } from "node:fs"
import { basename, join } from "node:path"
import {
  courseTree,
  exercise,
  numericQuestion,
  thalesLesson,
  twoBlankNumericQuestion,
} from "../../../packages/domain/test/catalog/lesson-documents.ts"
import { cookieHeader, send } from "../lib/request.ts"
import { cookiesOf, type Role } from "../lib/roles.ts"
import { REPO } from "../lib/settings.ts"

/** Un envoi de fichier, ce que actions/ ne sait pas décrire. `files` : champ → fichier de test/fixtures/files, ou document JSON. */
type Upload = {
  name: string
  role: Role
  method?: "POST" | "PATCH"
  path: string
  fields?: Readonly<Record<string, string>>
  files: Readonly<Record<string, string | { name: string; content: unknown }>>
}

/** Une DRENA de la graine. */
const SCHOOLS = {
  format: "lnclass.schools",
  version: 1,
  drena: "drena-abidjan-1",
  schools: [{ name: "Lycée de la Relecture", schoolsigle: "LDR", schoolstatus: "active", schooltype: "public" }],
}

/** Des sujets en blocs (jsonb), et des questions numériques avec leur tolérance : dans les exercices, car un entraînement reste dans la fiche. */
const STATEMENT_BLOCKS = [
  { type: "paragraph", text: "Lis le tableau, puis réponds à l'aide de $x = 2$." },
  { type: "box", label: "À retenir", tone: "remember", paragraphs: ["Deux droites parallèles « ne se coupent pas »."] },
  {
    type: "table",
    caption: "Relevé",
    headers: ["Jour", "Hauteur"],
    rows: [
      ["Lundi", "12"],
      ["Mardi", "15"],
    ],
  },
]
const blocksLesson = thalesLesson({
  name: "Thalès, blocs et nombres",
  exercises: [1, 2, 3, 4].map((number) => {
    const problem = exercise(`Problème ${number}`)
    const questions = [numericQuestion(), twoBlankNumericQuestion(), ...problem.questions.slice(2)]
    return { ...problem, statement_blocks: STATEMENT_BLOCKS, questions }
  }),
})

export const UPLOADS: readonly Upload[] = [
  {
    name: "leçon à sujets importée",
    role: "team_content",
    path: "/teams/imports",
    fields: { kind: "course_tree" },
    files: { "files[]": { name: "sujets.json", content: courseTree([thalesLesson({ name: "Thalès, relecture" })]) } },
  },
  {
    name: "leçon à sujets en blocs importée",
    role: "team_content",
    path: "/teams/imports",
    fields: { kind: "course_tree" },
    files: { "files[]": { name: "blocs.json", content: courseTree([blocksLesson]) } },
  },
  {
    name: "écoles importées",
    role: "team_content",
    path: "/teams/imports",
    fields: { kind: "schools" },
    files: { "files[]": { name: "ecoles.json", content: SCHOOLS } },
  },
  { name: "image d'article", role: "team_content", path: "/teams/blog/images", files: { "article_image[file]": "photos/photo.png" } },
  {
    name: "dessin d'annonce",
    role: "team_admin",
    path: "/teams/announcement-illustrations",
    fields: { name: "Relecture" },
    files: { file: "illustrations/pictogram.svg" },
  },
  { name: "photo de profil", role: "student", method: "PATCH", path: "/profile/photo", files: { photo: "photos/photo.png" } },
  {
    name: "compte rendu dicté",
    role: "team_field",
    path: "/teams/schools/EcoPaLmiers111/dictation",
    files: { audio: "audio/enregistrement.ogg" },
  },
]

const TYPES: Readonly<Record<string, string>> = {
  json: "application/json",
  ogg: "audio/ogg",
  png: "image/png",
  jpg: "image/jpeg",
  svg: "image/svg+xml",
}

export async function sendUpload(port: number, { role, method = "POST", path, fields = {}, files }: Upload): Promise<number> {
  const form = new FormData()
  for (const [name, value] of Object.entries(fields)) form.append(name, value)
  for (const [name, file] of Object.entries(files)) {
    const written = typeof file === "string" ? file : file.name
    const content = typeof file === "string" ? readFileSync(join(REPO, "test/fixtures/files", file)) : JSON.stringify(file.content)
    form.append(name, new File([content], basename(written), { type: TYPES[written.slice(written.lastIndexOf(".") + 1)] ?? "" }))
  }
  const encoded = new Response(form)
  const reply = await send({
    method,
    port,
    path: `/api${path}`,
    headers: {
      cookie: cookieHeader(cookiesOf(role).cookies),
      accept: "application/json",
      "content-type": encoded.headers.get("content-type") ?? "",
      "x-lnclass-request": "1",
    },
    body: Buffer.from(await encoded.arrayBuffer()),
  })
  return reply.status
}
