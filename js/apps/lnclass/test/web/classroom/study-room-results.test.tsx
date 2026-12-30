// @vitest-environment happy-dom
import { act } from "react"
import { describe, expect, it, vi } from "vitest"
import type { StudyRoomCopyModel, StudyRoomQuestion } from "#contracts/classroom/study-room-copies.ts"
import { StudyRoomCopy } from "#web/screens/classroom/study-room-copies/show.tsx"
import { StudyRoomResults } from "#web/screens/classroom/study-room-results/show.tsx"
import { one, texts } from "../communication/support.tsx"
import { mountFor, renderFor } from "./student-support.tsx"
import { question, resultCopy, results } from "./study-room-support.ts"

const options = (...words: string[]) => words.map((text, index) => ({ id: `o${index + 1}`, text }))
const line = (node: Element) => (node.textContent ?? "").replaceAll(/\s+/g, " ")
/** Tous les formats, dans l'ordre de leurs clés. */
const FORMATS: StudyRoomQuestion[] = (
  [
    {
      type: "single_choice",
      input: "choice_one",
      options: options("Juste", "Faux"),
      points: 1,
      exercise: "Thalès",
      statement: "On donne $AB = 3$.",
    },
    { type: "multiple_correct_2", input: "choice_many", options: options("A", "B", "C"), pick: 2, points: 4 },
    { type: "numeric", input: "blanks_text", blanks: 1, unit: "cm" },
    { type: "fill_blank", input: "blanks_text", blanks: 2 },
    { type: "select", input: "blanks_select", blanks: 1, blankOptions: [options("le", "la")] },
    { type: "ordering", input: "order", options: options("un", "deux", "trois") },
    {
      type: "matching",
      input: "match",
      options: options("Mali", "Ghana"),
      choices: [
        { id: "c1", text: "Bamako" },
        { id: "c2", text: "Accra" },
      ],
    },
    { type: "notebook", input: "long_text", starter: "Je vois que" },
    { type: "written", input: "long_text", prompt: "Calcule $\\int_0^2 x\\,dx$", details: "Justifie." },
  ] satisfies Partial<StudyRoomQuestion>[]
).map((given, index) => question({ key: `q${index + 1}`, prompt: `Consigne ${index + 1}`, ...given }))

describe("la composition", () => {
  const copy: StudyRoomCopyModel = {
    publicId: "s1",
    title: "Révision du soir",
    room: { kind: "classe", publicId: "c1", name: "3e A" },
    remaining: 1080,
    revision: 3,
    answers: { q1: "o2", q2: ["o1", "o3"], q3: ["42"], q5: ["o2"], q6: { o1: "2", o2: "1" }, q7: { o1: "c1" }, q9: "ma copie" },
    questions: FORMATS,
    railsDraftKey: "lnclass:study-room:s1:77",
  }

  it("chaque format a son champ, rempli par la copie déjà reçue", async () => {
    const root = await renderFor(<StudyRoomCopy copy={copy} />)
    expect(texts(root, "h1")).toEqual(["Révision du soir"])
    expect([texts(root, "#study_room_timer"), texts(root, "#study_room_progress")]).toEqual([["18 min 00 s"], ["7 sur 9 répondues"]])
    const checked = [...root.querySelectorAll<HTMLInputElement>("input[checked]")].map(({ name, value }) => `${name}=${value}`)
    expect(checked).toEqual(["answers[q1]=o2", "answers[q2][]=o1", "answers[q2][]=o3"])
    expect(root.querySelectorAll("[name='answers[q4][]']")).toHaveLength(2)
    expect(one(root, "[name='answers[q3][]']").getAttribute("inputmode")).toBe("decimal")
    const picked = [...root.querySelectorAll("select")].map((select) => select.querySelector("option[selected]")?.getAttribute("value"))
    expect(picked).toEqual(["o2", "2", "1", "", "c1", ""])
    expect(one(root, "[name='answers[q8]']").getAttribute("placeholder")).toBe("Je vois que")
    expect(one(root, "[name='answers[q9]']").textContent).toBe("ma copie")
    expect(line(one(root, "#study_room_q1"))).toContain("Question 1 · 1 point")
    expect(line(one(root, "#study_room_q2"))).toContain("4 points")
  })

  it("un invité et un visiteur n'ont pas la coque", async () => {
    const root = await renderFor(<StudyRoomCopy copy={copy} />, { shell: { user: null } })
    expect(root.querySelector("aside")).toBeNull()
  })

  it("les formules de l'énoncé et de la consigne sont écrites", async () => {
    const root = await mountFor(<StudyRoomCopy copy={copy} />)
    await vi.waitFor(async () => {
      await act(async () => {})
      expect(root.querySelector("#study_room_q9 .katex")).not.toBeNull()
    })
    expect(root.querySelector("#study_room_q1 .katex")).not.toBeNull()
  })
})

describe("les résultats", () => {
  const two = [question(), question({ key: "q2", prompt: "Écris un paragraphe" })]

  it("sans corrigé ni note : la comparaison question par question, aucun formulaire", async () => {
    const root = await renderFor(<StudyRoomResults results={results()} />)
    expect(texts(root, "#study_room_key_status")).toEqual(["Corrigé à venir"])
    expect([root.querySelector("#study_room_own_grade"), root.querySelector("#study_room_ranking")]).toEqual([null, null])
    expect(root.querySelectorAll("form[data-action-form]")).toHaveLength(0)
    const answer = line(one(root, "#study_room_result_q1"))
    expect(answer).toContain("ma copie")
    expect(answer).toContain("copie du camarade")
    expect(answer).not.toContain("points")
  })

  it("un membre absent voit le sujet et le corrigé, et sait pourquoi il ne voit pas les copies", async () => {
    const key = { kind: "manual", entries: { q1: { text: "Une plante fabrique son sucre." } } } as const
    const root = await renderFor(<StudyRoomResults results={results({ key, copies: [], canReadCopies: false })} />)
    expect(line(one(root, "#study_room_key_q1"))).toContain("Une plante fabrique son sucre.")
    expect(line(one(root, "#study_room_results"))).toContain("Tu n’as pas participé à cette séance")
    expect(root.querySelectorAll("[id^=study_room_own_], #study_room_result_q1 ul")).toHaveLength(0)
  })

  it("note, classement, puis chaque question repliée : réponse, points et corrigé", async () => {
    const own = resultCopy({
      name: "Awa K.",
      own: true,
      answers: { q1: "ma copie" },
      verdicts: { q1: "correct", q2: "wrong" },
      points: { q1: 10, q2: 0 },
      mark: 10,
      comment: "Bonne copie",
    })
    const root = await renderFor(
      <StudyRoomResults
        results={results({
          questions: two,
          scale: { q1: 10, q2: 10 },
          key: { kind: "manual", entries: { q1: { text: "Corrigé un" }, q2: { text: "Corrigé deux", explanation: "Parce que" } } },
          copies: [own, resultCopy()],
          ranking: [
            { rank: 1, name: "Awa K.", mark: 10, own: true },
            { rank: null, name: "Bintou D.", mark: null, own: false },
          ],
        })}
      />,
    )
    expect(line(one(root, "#study_room_own_grade"))).toBe("Ta note10 sur 20Bonne copie")
    expect([...root.querySelectorAll("#study_room_ranking li")].map(line)).toEqual(["1Toi10 sur 20", "–Bintou D.Non noté"])
    expect(texts(root, "#study_room_questions summary").map((text) => /\d+\/\d+/.exec(text)?.[0])).toEqual(["10/10", "0/10"])
    expect(line(one(root, "#study_room_own_q1"))).toContain("10 sur 10 points")
    expect(line(one(root, "#study_room_own_q2"))).toContain("Pas de réponse")
    expect(texts(root, "[id^=study_room_verdict_]")).toEqual(["Juste", "À revoir"])
    expect(line(one(root, "#study_room_key_q2"))).toBe("CorrigéCorrigé deuxParce que")
    const order = ["study_room_own_grade", "study_room_ranking", "study_room_result_q1"].map((id) => root.innerHTML.indexOf(`id="${id}"`))
    expect(order).toEqual(order.toSorted((a, b) => a - b))
  })

  it("une longue séance se replie, et la ligne du lecteur reste visible", async () => {
    const others = Array.from({ length: 6 }, (_, index) => resultCopy({ name: `Élève ${index}` }))
    const ranking = others.map(({ name }, index) => ({ rank: index + 1, name, mark: 20 - index, own: false }))
    const root = await mountFor(
      <StudyRoomResults results={results({ copies: others, ranking: [...ranking, { rank: 7, name: "Awa K.", mark: 1, own: true }] })} />,
    )
    const list = one(root, "#study_room_ranking")
    expect(list.querySelectorAll("li")).toHaveLength(7)
    expect(texts(list, "li:not([hidden])").filter((text) => text.includes("Toi"))).toHaveLength(1)
    expect(list.querySelectorAll("li:not([hidden])")).toHaveLength(4)
    expect(texts(list, "button")).toEqual(["Voir plus (3)"])
    expect(texts(root, "#study_room_result_q1 button")).toEqual(["Voir plus (3)"])
    expect(root.querySelectorAll("#study_room_result_q1 ul li[hidden]")).toHaveLength(3)
    await act(async () => one(list, "button").click())
    expect([list.querySelectorAll("li[hidden]").length, list.querySelectorAll("button").length]).toEqual([0, 0])
  })

  it("le correcteur publie et note : juste, fausse ou non marquée par question, jamais un nombre à saisir", async () => {
    const copies = [
      resultCopy({
        studentPublicId: "st1",
        name: "Awa Koné",
        verdicts: { q1: "correct", q2: "wrong" },
        points: { q1: 10, q2: 0 },
        mark: 10,
        comment: "Bien",
      }),
      resultCopy({ studentPublicId: "st2", name: "Bintou Diallo" }),
    ]
    const sent: { url: string; body: unknown }[] = []
    vi.stubGlobal("fetch", async (url: string, { body }: RequestInit = {}) => {
      if (body) sent.push({ url, body: JSON.parse(String(body)) })
      return Response.json({ errors: { base: ["x"] } }, { status: 422 })
    })
    const root = await mountFor(
      <StudyRoomResults results={results({ questions: two, scale: { q1: 10, q2: 10 }, copies, canGrade: true, canPublish: true })} />,
    )
    expect(one(root, "#study_room_publish_key").querySelectorAll("textarea")).toHaveLength(2)
    const form = one(root, "#study_room_grade_st1")
    expect([...form.querySelectorAll<HTMLInputElement>("input:checked")].map(({ name, value }) => [name, value])).toEqual([
      ["marks[q1]", "correct"],
      ["marks[q2]", "wrong"],
    ])
    expect(form.querySelectorAll("input:not([type=radio])")).toHaveLength(0)
    expect(line(form)).toContain("Question 1 · 10 points")
    expect(line(one(root, "#study_room_grade_st2"))).toContain("Non noté")
    await act(async () => one(form, "button[type=submit]").click())
    expect(sent).toEqual([
      { url: "/api/salle-de-revision/classe/c1/seances/s1/notes/st1", body: { marks: { q1: "correct", q2: "wrong" }, comment: "Bien" } },
    ])
  })

  it("sujet de leçon : une appréciation seulement, sans contrôle de note", async () => {
    const root = await renderFor(
      <StudyRoomResults
        results={results({
          key: { kind: "automatic", entries: {} },
          copies: [resultCopy({ studentPublicId: "st1", mark: 20 })],
          canGrade: true,
        })}
      />,
    )
    const form = one(root, "#study_room_grade_st1")
    expect([form.querySelectorAll("input[type=radio]").length, form.querySelectorAll("textarea[name=comment]").length]).toEqual([0, 1])
    expect(line(form)).toContain("Note sur 20 : 20")
    expect(root.querySelector("#study_room_publish_key")).toBeNull()
  })

  it("tous les formats se lisent en texte ; les formules des réponses sont écrites", async () => {
    const answers = { q1: "o1", q2: ["o1", "o3"], q3: ["42"], q5: ["o2"], q6: { o1: "2" }, q7: { o1: "c1", o2: "c2" }, q9: "$x^3$" }
    const model = results({ questions: FORMATS, scale: {}, copies: [resultCopy({ own: true, answers })] })
    const root = await mountFor(<StudyRoomResults results={model} />)
    expect(line(one(root, "#study_room_own_q2"))).toContain("A · C")
    expect(line(one(root, "#study_room_own_q7"))).toContain("Mali → Bamako · Ghana → Accra")
    expect(texts(root, "#study_room_questions > div > button")).toEqual(["Voir plus (6)"])
    await vi.waitFor(async () => {
      await act(async () => {})
      expect(root.querySelector("#study_room_own_q9 .katex")).not.toBeNull()
    })
  })
})
