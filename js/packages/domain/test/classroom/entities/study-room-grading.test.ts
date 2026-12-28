import { expect, test } from "vitest"
import { type StudyRoomData, StudyRoomGrading, type StudyRoomVerdict } from "../../../src/classroom/entities/study-room-grading.ts"

type Verdicts = readonly (readonly [answer: unknown, expected: StudyRoomVerdict])[]

const question = (input: string, extra: StudyRoomData = {}): StudyRoomData => ({ key: "q1", input, points: 2, ...extra })
const options = (texts: Readonly<Record<string, string>>) => Object.entries(texts).map(([id, text]) => ({ id, text }))
const verdicts = (asked: StudyRoomData, correction: StudyRoomData, cases: Verdicts) => {
  expect(cases.map(([answer]) => [answer, StudyRoomGrading.verdict(asked, correction, answer)])).toEqual(cases)
}

test("un choix unique n'est juste qu'avec la seule bonne proposition", () => {
  const asked = question("choice_one", { options: options({ o1: "Juste", o2: "Faux" }) })
  const correction = { correct: ["o1"] }
  verdicts(asked, correction, [
    ["o1", "correct"],
    ["o2", "wrong"],
    [["o1"], "wrong"],
    [null, "blank"],
    ["  ", "blank"],
  ])
  expect(StudyRoomGrading.expected(asked, correction)).toBe("Juste")
})

test("un choix multiple compare les ensembles, quel que soit l'ordre", () => {
  const asked = question("choice_many", { options: options({ o1: "A", o2: "B", o3: "C" }) })
  const correction = { correct: ["o1", "o3"] }
  verdicts(asked, correction, [
    [["o3", "o1"], "correct"],
    [["o1"], "wrong"],
    ["o1", "wrong"],
    [["", " "], "blank"],
  ])
  expect(StudyRoomGrading.expected(asked, correction)).toBe("A · C")
})

test("un trou de texte ignore casse, accents et espaces", () => {
  const asked = question("blanks_text", { type: "fill_blank" })
  const correction = { accepted: [["Yamoussoukro", "Yakro"], ["Été"]] }
  verdicts(asked, correction, [
    [[" yamoussoukro ", "ete"], "correct"],
    [["Yakro", "été"], "correct"],
    [["Abidjan", "été"], "wrong"],
    [["Yakro"], "wrong"],
  ])
  expect(StudyRoomGrading.expected(asked, correction)).toBe("Yamoussoukro / Yakro · Été")
})

test("un nombre se lit sans son unité et dans la tolérance", () => {
  const asked = question("blanks_text", { type: "numeric", unit: "cm" })
  const correction = { values: ["4,5"], tolerance: 0.5 }
  verdicts(asked, correction, [
    [["4,8 cm"], "correct"],
    [["4"], "correct"],
    [["6"], "wrong"],
    [["beaucoup"], "wrong"],
  ])
  expect(StudyRoomGrading.expected(asked, correction)).toBe("4,5 cm")
  expect(StudyRoomGrading.expected({ ...asked, unit: "" }, correction)).toBe("4,5")
})

test("un trou à choix compare la proposition choisie de chaque trou", () => {
  const asked = question("blanks_select", {
    blank_options: [options({ o1: "rouge", o2: "bleu" }), options({ o1: "un", o2: "deux" })],
  })
  const correction = { correct: ["o2", "o1"] }
  verdicts(asked, correction, [
    [["o2", "o1"], "correct"],
    [["o1", "o1"], "wrong"],
    ["o2", "wrong"],
  ])
  expect(StudyRoomGrading.expected(asked, correction)).toBe("bleu · un")
  expect(StudyRoomGrading.expected(asked, { correct: ["o9"] })).toBe("")
})

test("une remise en ordre demande chaque rang juste", () => {
  const asked = question("order", { options: options({ o1: "troisième", o2: "premier", o3: "deuxième" }) })
  const correction = { order: ["o2", "o3", "o1"] }
  verdicts(asked, correction, [
    [{ o2: "1", o3: "2", o1: "3" }, "correct"],
    [{ o2: "2", o3: "1", o1: "3" }, "wrong"],
    [["o2"], "wrong"],
    [{ o2: "", o3: "", o1: "" }, "blank"],
  ])
  expect(StudyRoomGrading.expected(asked, correction)).toBe("premier → deuxième → troisième")
})

test("un appariement demande chaque couple juste", () => {
  const asked = question("match", {
    options: options({ l1: "gauche", l2: "bas" }),
    choices: options({ r1: "droite", r2: "haut" }),
  })
  const correction = { pairs: { l1: "r2", l2: "r1" } }
  verdicts(asked, correction, [
    [{ l1: "r2", l2: "r1" }, "correct"],
    [{ l1: "r1", l2: "r2" }, "wrong"],
  ])
  expect(StudyRoomGrading.expected(asked, correction)).toBe("gauche → haut · bas → droite")
})

test("une réponse rédigée n'a pas de verdict et montre ses critères s'il y en a", () => {
  const asked = question("long_text")
  expect(StudyRoomGrading.verdict(asked, {}, "texte")).toBeNull()
  expect(StudyRoomGrading.expected(asked, { criteria: "Citer deux exemples" })).toBe("Citer deux exemples")
  expect(StudyRoomGrading.expected(asked, { criteria: null })).toBeNull()
})

test.each<[string, StudyRoomData[], StudyRoomData?]>([
  ["choice_one", [{}, { correct: null }, { correct: [] }, { correct: [null] }]],
  ["choice_many", [{}, { correct: [] }]],
  ["blanks_select", [{}, { correct: null }, { correct: [null] }, { correct: ["o1", null] }]],
  ["order", [{}, { order: [] }]],
  ["match", [{}, { pairs: {} }]],
  ["blanks_text", [{}, { values: [] }, { values: [""] }, { values: ["3", " "] }], { type: "numeric" }],
  ["blanks_text", [{}, { accepted: [] }, { accepted: [[]] }, { accepted: [[""]] }, { accepted: [["a"], ["  "]] }], { type: "fill_blank" }],
])("%s : une correction absente ou incomplète ne donne aucun verdict", (input, corrections, extra) => {
  const asked = question(input, extra)
  const answers = ["o1", null, ["3"], ["a", "b"]]
  const judged = corrections.flatMap((correction) => answers.map((answer) => StudyRoomGrading.verdict(asked, correction, answer)))
  expect(judged).toEqual(Array(corrections.length * answers.length).fill(null))
})

test("le texte attendu n'échoue jamais sur une correction absente", () => {
  const expected = (input: string, extra?: StudyRoomData) => StudyRoomGrading.expected(question(input, extra), {})
  expect(["choice_one", "choice_many", "order", "match", "blanks_select"].map((input) => expected(input))).toEqual(Array(5).fill(""))
  expect(expected("long_text")).toBeNull()
  expect(["numeric", "fill_blank"].map((type) => expected("blanks_text", { type }))).toEqual(["", ""])
})

test("un genre de question inconnu est une faute de programmation, pas une mauvaise réponse", () => {
  expect(() => StudyRoomGrading.verdict(question("hologram"), { x: 1 }, "a")).toThrow("hologram")
})
