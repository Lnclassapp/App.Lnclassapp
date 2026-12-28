import { type CopyQueue, createCopyQueue } from "../src/index.ts"
import { type Budget, type Choose, type Context, createDiskStore, FakeServer, World } from "../src/testing/index.ts"
import { answersOf, paper, ticking } from "./support.ts"

export type Setting = {
  /** Le rangement a `update` (transaction), ou seulement `write` et `readAll`. */
  atomic: boolean
  /** Les deux contextes partagent un verrou (Web Locks), ou non. */
  locked: boolean
}

/** Un téléphone : page et service worker sur le même disque, le même compte et le même serveur. */
export function phone({ atomic, locked }: Setting) {
  const server = new FakeServer("awa")
  const world = new World(server, { atomic })
  const account: { id: string | null } = { id: "awa" }
  const kept = new Set<string>()
  const synced = new Map<string, number>()
  const now = ticking()
  let drawn = ""

  const queueIn = (context: Context): CopyQueue =>
    createCopyQueue({
      store: context.store,
      send: context.send,
      studentId: () => account.id,
      now,
      uuid: () => drawn,
      trace: (event) => {
        if (event.event === "kept") kept.add(event.id)
        if (event.event === "synced") synced.set(event.id, (synced.get(event.id) ?? 0) + 1)
      },
      ...(locked ? { exclusive: context.exclusive } : {}),
    })

  /** Vrai à chaque instant. */
  function check(): void {
    const { visible, regressions } = world.disk
    for (const [id, copy] of visible) {
      if (copy.status === "synced" && !server.received.has(id)) fail(`${id} notée synced, absente du serveur`)
      if (copy.status === "rejected" && !server.rejected.has(id)) fail(`${id} notée rejected sans refus du serveur`)
    }
    for (const id of kept) if (!visible.has(id)) fail(`${id} tracée kept, absente du disque`)
    for (const id of synced.keys()) if (!server.received.has(id)) fail(`${id} tracée synced, absente du serveur`)
    if (atomic && regressions.length > 0) fail(`retour en arrière : ${regressions}`)
  }

  /** Vrai à la fin : après une dernière connexion de chaque compte, tout ce qui est promis est au serveur, une fois, intact. */
  async function finish(): Promise<void> {
    server.heal()
    const store = createDiskStore(world.disk)
    for (const student of ["awa", "koffi"]) {
      const queue = createCopyQueue({ store, send: server.send(), studentId: () => student, trace: () => undefined })
      server.cookie = student
      const summary = await queue.flush()
      if (summary.pending > 0 || summary.error !== null) fail(`il reste ${summary.pending} copie(s) : ${summary.error}`)
    }
    check()
    for (const id of kept) {
      const received = server.received.get(id)
      if (!received && !server.rejected.has(id)) fail(`${id} perdue`)
      if (received && JSON.stringify(received.copy.answers) !== JSON.stringify(answersOf(`réponse ${id}`))) fail(`${id} abîmée`)
      if (received && !id.startsWith(received.student)) fail(`${id} reçue pour ${received.student}`)
    }
    for (const request of server.requests) {
      if (request.ids.some((id) => !id.startsWith(request.student))) fail(`copie envoyée sous ${request.student}`)
    }
  }

  function fail(why: string): never {
    throw new Error([why, ...world.log].join("\n"))
  }

  /** Rejeter est permis (disque plein) : l'élève le voit, rien n'est promis. `drawn` : l'id est tiré par la file. */
  async function handIn(queue: CopyQueue, id: string, how: "drawn" | "given" = "given"): Promise<void> {
    drawn = id
    await Promise.allSettled([queue.handIn(paper(how === "given" ? id : undefined, `réponse ${id}`))])
  }

  return { world, server, account, kept, synced, queueIn, check, finish, fail, handIn }
}

export type SimulatedPhone = ReturnType<typeof phone>

export async function play(setting: Setting, budget: Budget, choose: Choose, scenario: (phone: SimulatedPhone) => void | Promise<void>) {
  const one = phone(setting)
  await scenario(one)
  await one.world.run(choose, budget, one.check)
  // Sans panne ni changement de compte, rien ne doit attendre un déclencheur de plus.
  if (one.world.faults === 0 && one.server.cookie === "awa" && one.server.poison.size === 0) {
    for (const id of one.kept) if (!one.server.received.has(id) && !one.server.rejected.has(id)) one.fail(`${id} attend sans raison`)
  }
  await one.finish()
  return one
}
