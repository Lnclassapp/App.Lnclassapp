import "fake-indexeddb/auto"
import { gradeCopy } from "@lnclass/grader"
import type { ExercisePack, Home, SentCopy, ServerCopy } from "@lnclass/trial-contract"
import { packDigest } from "../../api/src/infrastructure/pack-digest.ts"
import { LESSONS } from "../../api/src/seed/content.ts"
import { createApi } from "../src/lib/api.ts"
import { journalDb, phone as phoneDb } from "../src/lib/db.ts"
import type { Phone, PhoneEvents } from "../src/store/phone.ts"
import { createRuntime } from "../src/store/runtime.ts"

/** Un téléphone neuf : les bases de l'app rouvrent sur un disque vide. */
export async function blankPhone(): Promise<void> {
  await phoneDb.close()
  await journalDb.close()
  globalThis.indexedDB = new IDBFactory()
}

export const AWA = { public_id: "11111111-1111-4111-8111-111111111111", first_name: "Awa", contact: "0700000001", pin: "2580" }
export const KOFFI = { public_id: "22222222-2222-4222-8222-222222222222", first_name: "Koffi", contact: "0700000002", pin: "1470" }

let packs = 0
export function packOf(lesson = 0, change: Partial<ExercisePack> = {}): ExercisePack {
  const found = LESSONS[lesson]?.exercise
  if (!found) throw new Error("leçon absente du jeu d'essai")
  const { public_id, ...rest } = structuredClone(found)
  const token = `pack-${++packs}`
  return {
    ...rest,
    exercise_public_id: public_id,
    digest: packDigest(found.questions),
    pack_token: token,
    issued_at: "2026-12-28T08:00:00.000Z",
    ...change,
  }
}

const HOME = (first_name: string): Home => ({
  student: { public_id: first_name === "Awa" ? AWA.public_id : KOFFI.public_id, first_name },
  lessons: LESSONS.map(({ html: _html, exercise, ...rest }) => ({ ...rest, exercise_public_id: exercise.public_id })),
})

/** Le serveur, vu de fetch : un cookie, des copies, et les pannes que le test commande. */
export function fakeServer() {
  const state = {
    down: false,
    cookie: null as string | null,
    copies: [] as (ServerCopy & { student: string })[],
    requests: [] as string[],
    /** Tient la réponse d'une adresse jusqu'à ce que le test la lâche. */
    held: new Map<string, Promise<void>>(),
    pack: () => packOf(),
  }
  const json = (body: unknown, status = 200) => Response.json(body, { status })

  function receive(student: string, copy: SentCopy) {
    const known = state.copies.find((one) => one.client_copy_id === copy.client_copy_id)
    if (known) return { client_copy_id: copy.client_copy_id, status: "already_synced", percent: known.percent }
    const { percent } = gradeCopy(packOf().questions, copy.answers)
    const { client_copy_id, exercise_public_id, submitted_at } = copy
    state.copies.push({ client_copy_id, exercise_public_id, submitted_at, percent, received_at: submitted_at, student })
    return { client_copy_id, status: "synced", percent }
  }

  function answer(name: string, body: string): Response {
    if (name === "POST /session") {
      const { contact, pin } = JSON.parse(body) as { contact: string; pin: string }
      const student = [AWA, KOFFI].find((one) => one.contact === contact && one.pin === pin)
      if (!student) return json({ error: "invalid_credentials" }, 401)
      state.cookie = student.public_id
      return json({ student: { public_id: student.public_id, first_name: student.first_name } })
    }
    const who = [AWA, KOFFI].find((one) => one.public_id === state.cookie)
    if (!who) return json({ error: "unauthenticated" }, 401)
    if (name === "DELETE /session") {
      state.cookie = null
      return new Response(null, { status: 204 })
    }
    if (name === "GET /home") return json(HOME(who.first_name))
    if (name.endsWith("/pack")) return json(state.pack())
    if (name === "GET /copies") return json({ copies: state.copies.filter((one) => one.student === who.public_id) })
    if (name === "POST /offline_copies") {
      const { student_public_id, copies } = JSON.parse(body) as { student_public_id: string; copies: SentCopy[] }
      if (student_public_id !== who.public_id) return json({ error: "account_changed" }, 409)
      return json({ results: copies.map((copy) => receive(who.public_id, copy)) })
    }
    return json({ error: "not_found" }, 404)
  }

  const send: typeof fetch = async (input, init) => {
    const name = `${init?.method} ${String(input).replace("/api/v1", "")}`
    state.requests.push(name)
    if (state.down) throw new TypeError("Failed to fetch")
    // Le serveur agit tout de suite ; c'est la réponse qui traîne.
    const reply = answer(name, String(init?.body ?? ""))
    const held = state.held.get(name)
    if (held)
      await Promise.race([held, new Promise((_, reject) => init?.signal?.addEventListener("abort", () => reject(new Error("coupée"))))])
    return reply
  }
  return Object.assign(state, { send })
}
export type FakeServer = ReturnType<typeof fakeServer>

export function fakePhone() {
  let events: PhoneEvents | null = null
  const calls: string[] = []
  const phone: Phone = {
    connected: () => true,
    visible: () => true,
    listen: (given) => {
      events = given
    },
    announce: (signal) => void calls.push(`announce ${signal}`),
    registerSync: async () => void calls.push("sync"),
    askToPersist: async () => void calls.push("persist"),
  }
  const heard = () => {
    if (!events) throw new Error("l'app n'écoute pas encore le téléphone")
    return events
  }
  return { phone, calls, heard }
}

/** L'app entière sans écran : la vraie base (fake-indexeddb), la vraie file, un faux serveur. */
export function openApp(server: FakeServer) {
  const device = fakePhone()
  const runtime = createRuntime({ phone: device.phone, createApi: (options) => createApi({ ...options, fetch: server.send }) })
  return { runtime, ...device }
}

export const handInOf = (pack: ExercisePack, client_copy_id: string = crypto.randomUUID()) => ({
  pack,
  client_copy_id,
  answers: {},
  started_at: "2026-12-28T08:00:00.000Z",
})

export async function until(check: () => boolean | Promise<boolean>, ms = 2_000): Promise<void> {
  const end = Date.now() + ms
  while (!(await check())) {
    if (Date.now() > end) throw new Error("jamais arrivé")
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
}
