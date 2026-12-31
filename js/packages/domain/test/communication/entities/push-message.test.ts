import { expect, test } from "vitest"
import { PushCandidate, type PushVariables } from "../../../src/communication/entities/push-candidate.ts"
import { PushMessage, type Translate } from "../../../src/communication/entities/push-message.ts"
import { PushMotive } from "../../../src/communication/entities/push-motive.ts"

/** Les gabarits de config/locales/communication/push.fr.yml ; « | » sépare le singulier du pluriel. */
const TEXTS: Record<string, string> = {
  title: "Lnclass",
  "messages.inactive.body": "Ta classe avance. Un exercice t'attend sur Lnclass.",
  "messages.assignment_due.body": "Un devoir de %{material} est à rendre demain.",
  "messages.assignment_new.body":
    "Ton prof de %{material} t'a donné %{count} exercice.|Ton prof de %{material} t'a donné %{count} exercices.",
  "messages.assignment_new.grouped":
    "%{count} nouvel exercice t'attend : %{materials}.|%{count} nouveaux exercices t'attendent : %{materials}.",
  "messages.quiz_prep.body":
    "Prépare ton interro de %{material} de demain : %{count} exercice.|Prépare ton interro de %{material} de demain : %{count} exercices.",
  "messages.announcement.body": "Nouvelle annonce de Lnclass.",
  "messages.result.copy.body": "Ta copie de %{material} est corrigée.",
  "messages.result.medal.body": "Bravo ! Une nouvelle médaille en %{material}.",
  "messages.unfinished.body": "Tu as commencé un exercice de %{material}. Termine-le !",
  "messages.teacher_assignment.body":
    "%{count} classe a cours aujourd'hui et attend votre exercice.|%{count} classes ont cours aujourd'hui et attendent votre exercice.",
}
const translate: Translate = (key, variables = {}) => {
  const [one, other] = TEXTS[key.replace("communication.push.", "")]?.split("|") ?? []
  const text = other !== undefined && variables.count !== 1 ? other : one
  if (text === undefined) throw new Error(`traduction absente : ${key}`)
  // Une variable absente laisse son %{…} dans le texte ; une variable de trop s'ajoute, pour qu'une fuite se voie.
  const extras = Object.entries(variables).filter(([name]) => !text.includes(`%{${name}}`))
  return text.replace(/%\{(\w+)\}/g, (hole, name) => String(variables[name] ?? hole)) + extras.map(([, value]) => ` ${value}`).join("")
}

const messageFor = (motive: string, variables: PushVariables = {}) =>
  PushMessage.for(new PushCandidate({ userId: 1, motive, objectKey: `${motive}:k`, url: "/ma-classe", variables }), translate)
const CASES: [string, PushVariables][] = [
  ["inactive", {}],
  ["assignment_due", { material: "Maths" }],
  ["assignment_new", { material: "Maths", count: 3 }],
  ["quiz_prep", { material: "Maths", count: 2 }],
  ["announcement", {}],
  ["result", { material: "Maths", kind: "copy" }],
  ["unfinished", { material: "Maths" }],
  ["teacher_assignment", { count: 2 }],
]

test("les huit motifs ont leur gabarit", () => {
  expect(CASES.map(([motive]) => motive).sort()).toEqual([...PushMotive.ALL].sort())
})

test.each(CASES)("%s : le titre, le lien et l'étiquette du motif", (motive, variables) => {
  const message = messageFor(motive, variables)
  expect(message).toMatchObject({ title: "Lnclass", url: "/ma-classe", tag: motive })
  expect(message.body).not.toBe("")
  expect(message.body).not.toContain("%{")
})

test.each<[string, PushVariables, string]>([
  ["assignment_due", { material: "Maths" }, "Un devoir de Maths est à rendre demain."],
  ["assignment_new", { material: "Maths", count: 3 }, "Ton prof de Maths t'a donné 3 exercices."],
  ["assignment_new", { material: "Maths", count: 1 }, "Ton prof de Maths t'a donné 1 exercice."],
  ["quiz_prep", { material: "Maths", count: 2 }, "Prépare ton interro de Maths de demain : 2 exercices."],
  ["quiz_prep", { material: "Maths", count: 1 }, "Prépare ton interro de Maths de demain : 1 exercice."],
  ["result", { material: "Maths", kind: "copy" }, "Ta copie de Maths est corrigée."],
  ["result", { material: "Maths", kind: "medal" }, "Bravo ! Une nouvelle médaille en Maths."],
  ["teacher_assignment", { count: 1 }, "1 classe a cours aujourd'hui et attend votre exercice."],
  ["teacher_assignment", { count: 3 }, "3 classes ont cours aujourd'hui et attendent votre exercice."],
])("les textes de PRD §3.1 : %s %o", (motive, variables, body) => {
  expect(messageFor(motive, variables).body).toBe(body)
})

test.each(CASES)("%s : aucune donnée personnelle n'entre dans le texte, même si on la lui passe", (motive, variables) => {
  const extras = {
    name: "Awa Koné",
    contact: "0100000001",
    score: 17,
    level: "Platine-Z9",
    title: "Fermeture exceptionnelle",
    classroom: "3e B",
  }
  const { body } = messageFor(motive, { ...variables, ...extras })
  for (const value of Object.values(extras)) expect(body).not.toContain(String(value))
})

test("un résultat sans sa nature est refusé", () => {
  expect(() => messageFor("result", { material: "Maths" })).toThrow("kind")
})

const assignment = (key: string, material: string, count: number) =>
  new PushCandidate({
    userId: 1,
    motive: "assignment_new",
    objectKey: key,
    url: `/students/classroom#devoir-${key}`,
    variables: { material, count },
  })

test("plusieurs envois d'exercices : le nombre total, chaque matière une fois, le lien de la page des devoirs", () => {
  const group = [assignment("a", "Maths", 2), assignment("b", "SVT", 1), assignment("c", "Maths", 1), assignment("d", "Anglais", 1)]

  expect(PushMessage.forAssignments(group, translate)).toEqual(
    new PushMessage({
      title: "Lnclass",
      body: "5 nouveaux exercices t'attendent : Maths, SVT et Anglais.",
      url: "/students/classroom",
      tag: "assignment_new",
    }),
  )
})

test("un seul envoi garde son texte et son lien", () => {
  const only = assignment("a", "Maths", 3)

  expect(PushMessage.forAssignments([only], translate)).toEqual(PushMessage.for(only, translate))
})
