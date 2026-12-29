// @vitest-environment happy-dom
import { act } from "react"
import { afterEach, expect, it, vi } from "vitest"
import type { PracticeCheck } from "#contracts/catalog/practice-checks.ts"
import revisionCampaigns from "#i18n/generated/catalog/revision_campaigns.ts"
import revisionSheets from "#i18n/generated/catalog/revision_sheets.ts"
import { scope } from "#i18n/index.ts"
import type { GuestPractice } from "#web/screens/catalog/practice-checks/result.tsx"
import { Practice } from "#web/screens/catalog/revision-sheets/practice.tsx"
import { questions } from "../../server/api/catalog/practice-questions.ts"
import { mount, one, press, texts } from "../communication/support.tsx"
import { lesson } from "./revision-support.ts"

// L'écran d'une campagne : ici, on vérifie seulement qu'il prend la place de la demande.
vi.mock("#web/screens/catalog/revision-campaigns/print-link.tsx", () => ({
  PrintLink: ({ campaignPath }: { campaignPath: string }) => <p id="print-link">{campaignPath}</p>,
}))

const t = scope(revisionSheets, "catalog.revision_sheets.practice")
const tc = scope(revisionCampaigns, "catalog.revision_campaigns")
const PATH = "/api/courses/racines-carrees/notions/simplifier/practice_check"
const GUEST: GuestPractice = { campaignPath: "bac-2027", revisionAttempt: "essai1" }

type Sent = { url: string; body: unknown }
/** L'API, une réponse par envoi, dans l'ordre. */
function answering(...replies: { status?: number; body: unknown }[]): Sent[] {
  const sent: Sent[] = []
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    sent.push({ url, body: JSON.parse(String(init.body)) })
    if (url.endsWith("/commencer")) return new Response(null, { status: 204 })
    const reply = replies.shift()
    if (!reply) throw new Error(`appel imprévu : ${url}`)
    return Response.json(reply.body, { status: reply.status ?? 200 })
  })
  return sent
}
function practice(guest?: GuestPractice, given: Parameters<typeof lesson>[0][number]["practice"] = [questions.twoBlanks]) {
  const [notion] = lesson([{ slug: "simplifier", name: "Simplifier", practice: given }]).notions
  if (!notion?.practice) throw new Error("entraînement attendu")
  return mount(<Practice notion={{ slug: notion.slug, practice: notion.practice }} courseSlug="racines-carrees" guest={guest} />)
}
const check = (verdicts: PracticeCheck["questions"][number]["verdicts"], status: PracticeCheck["status"]): PracticeCheck => ({
  status,
  questions: [{ number: 1, verdicts, expected: ["4,8 cm", "3 cm"], explanation: "Par le théorème de **Thalès**." }],
})
const box = (root: ParentNode, at: number) => one<HTMLInputElement>(root, `input[name='answers[0][blanks][${at}]']`)
const type = (input: HTMLInputElement, value: string) =>
  act(async () => {
    input.value = value
    input.dispatchEvent(new Event("input", { bubbles: true }))
  })
const verify = (root: ParentNode) => press(one(root, "form button.sheet-button[type=submit]"))

afterEach(() => vi.restoreAllMocks())

it("CA-6 — « Vérifier » : un verdict par case, en mots, la saisie gardée, la correction seulement après", async () => {
  const sent = answering(
    { body: { state: "checked", check: check(["wrong", "blank"], "incomplete") } },
    { body: { state: "checked", check: check(["correct", "correct"], "all_correct") } },
  )
  const root = await practice()
  expect(root.querySelector(".sheet-verdict, .sheet-practice-correction, .sheet-practice-feedback")).toBeNull()
  await type(box(root, 0), "5")
  await verify(root)

  const digest = one<HTMLInputElement>(root, "input[name=digest]").value
  // La case vide part aussi : c'est elle que le serveur dit « à compléter ».
  expect(sent).toEqual([{ url: PATH, body: { digest, answers: { 0: { blanks: { 0: "5", 1: "" } } } } }])
  expect([...root.querySelectorAll(".sheet-verdict")].map((node) => [node.getAttribute("data-verdict"), node.textContent])).toEqual([
    ["wrong", `✗ ${t(".wrong")}`],
    ["blank", `… ${t(".blank")}`],
  ])
  for (const at of [0, 1]) {
    const input = box(root, at)
    expect(input.getAttribute("aria-invalid")).toBe("true")
    expect(one(root, `#${input.getAttribute("aria-describedby")}`).className).toBe("sheet-verdict")
  }
  expect(box(root, 0).value).toBe("5")
  expect(texts(root, "[role=status]")).toEqual([t(".incomplete")])
  const correction = one<HTMLDetailsElement>(root, "details.sheet-practice-correction")
  expect([correction.open, texts(correction, ".sheet-practice-expected")]).toEqual([
    false,
    [t(".expected", { question: t(".question", { number: 1 }), answers: "4,8 cm ; 3 cm" })],
  ])
  expect(texts(correction, "li b")).toEqual(["Thalès"])

  await type(box(root, 0), "4,8")
  await verify(root)
  expect(texts(root, "[role=status]")).toEqual([t(".all_correct")])
  expect(root.querySelector("[aria-invalid], .sheet-verdict:not([data-verdict=correct])")).toBeNull()
})

it("CA-8 — trop de vérifications : la phrase, sans verdict, et la saisie reste", async () => {
  answering({ status: 429, body: { state: "rate_limited", errors: { base: [t(".rate_limited")] } } })
  const root = await practice()
  await type(box(root, 0), "5")
  await verify(root)
  expect(texts(root, "[role=alert]")).toEqual([t(".rate_limited")])
  expect([box(root, 0).value, root.querySelector(".sheet-practice-correction")]).toEqual(["5", null])
})

it("l'entraînement a changé : ni formulaire ni corrigé, « Recharger » ramène à la notion", async () => {
  answering({ status: 409, body: { state: "changed", errors: { base: [t(".changed")] } } })
  const root = await practice()
  await verify(root)
  expect(texts(root, "[role=alert]")).toEqual([t(".changed")])
  expect(root.querySelector("form")).toBeNull()
  expect(one(root, "a.sheet-button").getAttribute("href")).toBe("/courses/racines-carrees#notion-simplifier")
})

it("la période gratuite finie : le lien vers l'abonnement", async () => {
  answering({ status: 402, body: { state: "subscription_required", errors: { base: ["Abonne-toi."] } } })
  const root = await practice()
  await verify(root)
  expect(texts(root, "turbo-frame a[href='/abonnement']")).toEqual(["Abonne-toi."])
})

it("une rédaction seule se finit par « J'ai fini », correction ouverte, sans bilan", async () => {
  const done = { status: "done", questions: [{ number: 1, verdicts: [], expected: [], explanation: "Un corrigé." }] }
  answering({ body: { state: "checked", check: done } })
  const root = await practice(undefined, [questions.written])
  expect(texts(root, "button[type=submit]")).toEqual([t(".done")])
  await verify(root)
  expect(one<HTMLDetailsElement>(root, "details.sheet-practice-correction").open).toBe(true)
  expect([texts(root, "[role=status] p"), texts(root, ".sheet-practice-expected")]).toEqual([[], [t(".question", { number: 1 })]])
})

it("l'invité d'une campagne : « commencé » dit une fois par essai, le jeton renouvelé, puis le groupe et la fiche à imprimer", async () => {
  const sent = answering(
    {
      body: { state: "checked", check: check(["correct", "wrong"], "some_wrong"), revisionAttempt: "essai2", revisionContact: "contact1" },
    },
    { status: 422, body: { errors: { phone: ["Écris un numéro de téléphone."] } } },
    { body: {} },
  )
  const root = await practice(GUEST)
  await type(box(root, 0), "4")
  await type(box(root, 0), "4,8")
  await verify(root)
  expect(sent.map(({ url }) => url)).toEqual(["/api/r/bac-2027/commencer", "/api/r/bac-2027/corriger"])
  expect(sent[0]?.body).toEqual({ revision_attempt: "essai1" })
  expect(sent[1]?.body).toMatchObject({ revision_attempt: "essai1" })
  expect(one<HTMLInputElement>(root, "input[name=revision_attempt]").value).toBe("essai2")
  expect(one<HTMLDetailsElement>(root, "details.sheet-practice-correction").open).toBe(true)
  expect(texts(root, "a[href='/r/bac-2027/groupe?from=result']")).toEqual([tc(".show.join_group")])

  const phone = one<HTMLInputElement>(root, "#revision_phone[type=tel][required]")
  const ask = one(root, "turbo-frame#revision_contact_bac-2027 button[type=submit]")
  await type(phone, "12")
  await press(ask)
  expect(texts(root, "#revision_phone_error[role=alert]")).toEqual(["Écris un numéro de téléphone."])
  expect([phone.value, phone.getAttribute("aria-invalid")]).toEqual(["12", "true"])
  await type(phone, "0700000000")
  await press(ask)
  expect(sent.at(-1)).toEqual({ url: "/api/r/bac-2027/contact", body: { revision_contact: "contact1", phone: "0700000000" } })
  expect(texts(root, "#print-link")).toEqual(["bac-2027"])
})
