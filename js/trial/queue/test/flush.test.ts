import { MAX_COPIES_PER_SEND, MAX_SEND_BYTES, type SyncResult } from "@lnclass/trial-contract"
import { describe, expect, test, vi } from "vitest"
import { createCopyQueue, type FlushSummary, SendError } from "../src/index.ts"
import { gate, handInOffline, ids, paper, rejected, setUp } from "./support.ts"

describe("l'envoi", () => {
  test("une copie rendue part toute seule, sans la note du téléphone", async () => {
    const phone = setUp()
    await phone.queue.handIn(paper("a"))
    const summary = await phone.queue.flush()
    expect(summary).toEqual({ synced: 1, rejected: 0, pending: 0, error: null })
    expect(phone.events).toEqual([
      { event: "kept", id: "a" },
      { event: "synced", id: "a", percent: 50 },
      { event: "queue", pending: 0, error: null },
    ])
    expect(phone.store.disk.visible.get("a")).toMatchObject({ status: "synced", server_percent: 50, provisional_percent: 80 })
    const sent = phone.server.received.get("a")?.copy
    expect(Object.keys(sent ?? {}).sort()).toEqual([
      "answers",
      "client_copy_id",
      "exercise_public_id",
      "pack_token",
      "started_at",
      "submitted_at",
    ])
  })

  test("already_synced vaut synced", async () => {
    const phone = setUp()
    await handInOffline(phone, ["a"])
    phone.server.scripted.set("a", { client_copy_id: "a", status: "already_synced", percent: 70 })
    expect(await phone.queue.flush()).toMatchObject({ synced: 1, pending: 0 })
    expect(phone.store.disk.visible.get("a")?.server_percent).toBe(70)
  })

  test("deux appels en même temps partagent le même envoi", async () => {
    const phone = setUp()
    await handInOffline(phone, ["a"])
    await Promise.all([phone.queue.flush(), phone.queue.flush()])
    expect(phone.server.requests).toHaveLength(1)
  })

  test("une copie rendue pendant un envoi part sans autre déclencheur", async () => {
    const slow = gate()
    const phone = setUp()
    const send = vi.fn(phone.server.send())
    const queue = createCopyQueue({
      store: phone.store,
      studentId: () => "awa",
      trace: () => undefined,
      send: async (student, copies) => {
        await slow.opened
        return send(student, copies)
      },
    })
    const summaries: FlushSummary[] = []
    queue.subscribe((summary) => summaries.push(summary))
    await queue.handIn(paper("a"))
    await new Promise((resolve) => setImmediate(resolve))
    await queue.handIn(paper("b"))
    slow.open()
    await vi.waitFor(() => expect(summaries).toEqual([{ synced: 2, rejected: 0, pending: 0, error: null }]))
    expect(phone.server.requests.map((request) => request.ids)).toEqual([["a"], ["b"]])
  })

  test("rendue juste quand un envoi se termine, une copie part quand même", async () => {
    for (let wait = 0; wait < 80; wait += 1) {
      const phone = setUp()
      void phone.queue.flush()
      for (let tick = 0; tick < wait; tick += 1) await null
      await phone.queue.handIn(paper("a"))
      await new Promise((resolve) => setImmediate(resolve))
      expect(phone.status("a"), `après ${wait} tours`).toBe("synced")
    }
  })

  test("un appel arrivé pendant un envoi qui échoue a droit à son propre essai", async () => {
    const phone = setUp()
    await handInOffline(phone, ["a"])
    let calls = 0
    const queue = createCopyQueue({
      store: phone.store,
      studentId: () => "awa",
      trace: () => undefined,
      send: async (student, copies) => {
        calls += 1
        if (calls > 1) return phone.server.send()(student, copies)
        // Le réseau revient, l'app relance, mais la requête d'avant meurt.
        void queue.flush()
        throw new SendError("network")
      },
    })
    expect(await queue.flush()).toMatchObject({ synced: 1, error: null })
    expect(calls).toBe(2)
  })

  test("subscribe reçoit chaque bilan, jusqu'au désabonnement", async () => {
    const phone = setUp()
    const listener = vi.fn()
    const stop = phone.queue.subscribe(listener)
    await phone.queue.flush()
    stop()
    await phone.queue.flush()
    expect(listener).toHaveBeenCalledTimes(1)
  })
})

describe("les lots", () => {
  test("20 copies au plus, la plus ancienne d'abord", async () => {
    const phone = setUp()
    const all = ids(45)
    await handInOffline(phone, all)
    expect(await phone.queue.flush()).toMatchObject({ synced: 45, pending: 0 })
    expect(phone.server.requests.map((request) => request.ids.length)).toEqual([MAX_COPIES_PER_SEND, MAX_COPIES_PER_SEND, 5])
    expect(phone.server.requests.flatMap((request) => request.ids)).toEqual(all)
  })

  // « é » compte 2 octets, « € » 3 : la taille se mesure en UTF-8, pas en caractères.
  test.each(["x", "é", "€", "😀", '"', "\ud800"])("256 Kio au plus par envoi, texte « %s »", async (character) => {
    const phone = setUp()
    await handInOffline(phone, ids(30), character.repeat(20_000 / character.length))
    expect(await phone.queue.flush()).toMatchObject({ synced: 30, pending: 0, error: null })
    const sizes = phone.server.requests.map((request) => request.bytes)
    expect(Math.max(...sizes)).toBeLessThanOrEqual(MAX_SEND_BYTES)
    expect(sizes.length).toBeGreaterThan(2)
  })

  test("à l'octet près : une copie de 256 Kio tout juste part, un octet de plus la retient sans bloquer les autres", async () => {
    const phone = setUp()
    await handInOffline(phone, ["x"], "")
    await phone.queue.flush()
    const empty = phone.server.requests[0]?.bytes ?? 0
    await handInOffline(phone, ["a"], "x".repeat(MAX_SEND_BYTES - empty + 1))
    await handInOffline(phone, ["b"], "x".repeat(MAX_SEND_BYTES - empty))
    await handInOffline(phone, ["c"])
    expect(await phone.queue.flush()).toEqual({ synced: 2, rejected: 0, pending: 1, error: "oversize" })
    expect(phone.server.requests.map((request) => request.bytes)).toEqual([MAX_SEND_BYTES, expect.any(Number)])
    expect(phone.status("a")).toBe("pending")
  })
})

test.each([
  [0, 1],
  [1, 2],
])("trois copies ensemble, virgules comprises : la limite plus %s octet fait %s envoi(s)", async (extra, requests) => {
  const phone = setUp()
  await handInOffline(phone, ["x", "y", "z"], "")
  await phone.queue.flush()
  const room = MAX_SEND_BYTES - (phone.server.requests[0]?.bytes ?? 0)
  await handInOffline(phone, ["a", "b"], "x".repeat(1000))
  await handInOffline(phone, ["c"], "x".repeat(room - 2000 + extra))
  expect(await phone.queue.flush()).toMatchObject({ synced: 3 })
  expect(phone.server.requests).toHaveLength(requests)
})

describe("ce qui fait sortir une copie de l'attente", () => {
  test.each(["wrong_owner", "expired", "stale", "forbidden", "invalid"] as const)("le refus définitif %s", async (reason) => {
    const phone = setUp()
    await handInOffline(phone, ["a", "b"])
    phone.server.scripted.set("a", { client_copy_id: "a", status: "rejected", reason })
    expect(await phone.queue.flush()).toEqual({ synced: 1, rejected: 1, pending: 0, error: null })
    expect(phone.store.disk.visible.get("a")).toMatchObject({ status: "rejected", reason, server_percent: null })
    expect(phone.events).toContainEqual({ event: "rejected", id: "a", reason })
  })

  test.each([
    ["paused", rejected("a", "paused"), "paused"],
    ["locked", rejected("a", "locked"), "locked"],
    ["error", rejected("a", "error"), "error"],
    ["une raison inconnue", rejected("a", "nouvelle_raison"), "unanswered"],
    ["une raison piégée", rejected("a", "constructor"), "unanswered"],
    ["un état inconnu", { client_copy_id: "a", status: "queued" } as unknown as SyncResult, "unanswered"],
    ["aucune réponse", null, "unanswered"],
  ])("%s la laisse en attente, une seule fois par envoi", async (_name, scripted, error) => {
    const phone = setUp()
    await handInOffline(phone, ["a", "b"])
    phone.server.scripted.set("a", scripted)
    expect(await phone.queue.flush()).toEqual({ synced: 1, rejected: 0, pending: 1, error })
    expect(phone.server.requests).toHaveLength(1)
    phone.server.scripted.clear()
    expect(await phone.queue.flush()).toEqual({ synced: 1, rejected: 0, pending: 0, error: null })
  })

  test("une copie « plus tard » n'est pas renvoyée par le passage d'une copie neuve, et son échec reste dans le bilan", async () => {
    const phone = setUp()
    await handInOffline(phone, ["a"])
    phone.server.scripted.set("a", rejected("a", "paused"))
    const flying = phone.queue.flush()
    await phone.queue.handIn(paper("b"))
    expect(await flying).toEqual({ synced: 1, rejected: 0, pending: 1, error: "paused" })
    expect(phone.server.requests.flatMap((request) => request.ids).sort()).toEqual(["a", "b"])
  })

  test("un résultat pour une copie absente du lot est ignoré, même si elle attend", async () => {
    const phone = setUp()
    await handInOffline(phone, [...ids(20), "z"])
    phone.server.scripted.set("copie-000", { client_copy_id: "z", status: "synced", percent: 100 })
    phone.server.scripted.set("copie-001", rejected("inconnue", "invalid"))
    phone.server.scripted.set("z", null)
    expect(await phone.queue.flush()).toMatchObject({ synced: 18, rejected: 0, pending: 3 })
    expect(phone.status("z")).toBe("pending")
    expect(phone.store.disk.visible.has("inconnue")).toBe(false)
  })

  test.each([[null], [undefined], [{}], ["ok"]])("une réponse sans liste (%s) ne change rien", async (reply) => {
    const phone = setUp({ send: async () => reply as unknown as SyncResult[] })
    await phone.queue.handIn(paper("a"))
    expect(await phone.queue.flush()).toMatchObject({ pending: 1, error: "unreadable" })
  })
})

describe("les pannes", () => {
  test.each(["network", "auth", "unreadable", "http_403", "http_429", "http_503"] as const)(
    "%s arrête l'envoi et garde tout",
    async (code) => {
      const send = vi.fn(() => Promise.reject(new SendError(code)))
      const phone = setUp({ send })
      await handInOffline(phone, ids(45))
      send.mockClear()
      expect(await phone.queue.flush()).toEqual({ synced: 0, rejected: 0, pending: 45, error: code })
      expect(send).toHaveBeenCalledTimes(1)
    },
  )

  test("un bogue de l'envoi se voit dans le bilan et garde tout", async () => {
    const phone = setUp({ send: () => Promise.reject(new TypeError("x n'existe pas")) })
    await phone.queue.handIn(paper("a"))
    expect(await phone.queue.flush()).toMatchObject({ pending: 1, error: "TypeError: x n'existe pas" })
  })

  test.each(["http_422", "http_413", "http_400", "http_500"] as const)("trois copies en %s ne bloquent pas les autres", async (code) => {
    const phone = setUp()
    const all = ids(60)
    const poison = ["copie-000", "copie-001", "copie-033"]
    await handInOffline(phone, all)
    for (const id of poison) phone.server.poison.set(id, code)
    expect(await phone.queue.flush()).toEqual({ synced: 57, rejected: 0, pending: 3, error: code })
    expect(all.filter((id) => phone.status(id) === "pending")).toEqual(poison)

    // Ensuite elles partent seules et en dernier : une requête chacune, la copie neuve d'abord.
    await handInOffline(phone, ["neuve"])
    await phone.queue.flush()
    expect(phone.server.requests.map((request) => request.ids)).toEqual([["neuve"], ...poison.map((id) => [id])])

    phone.server.poison.clear()
    expect(await phone.queue.flush()).toMatchObject({ synced: 3, pending: 0, error: null })
  })

  test("un serveur en 500 pour tout le monde ne reçoit pas des centaines de requêtes, et rien ne se perd", async () => {
    const phone = setUp()
    const all = ids(100)
    await handInOffline(phone, all)
    for (const id of all) phone.server.poison.set(id, "http_500")
    expect(await phone.queue.flush()).toMatchObject({ pending: 100, error: "http_500" })
    expect(phone.server.requests.length).toBeLessThan(25)
    phone.server.poison.clear()
    expect(await phone.queue.flush()).toMatchObject({ synced: 100, pending: 0 })
  })

  test("si une copie est passée, le serveur n'est pas en panne : toutes les autres sont essayées", async () => {
    const phone = setUp()
    const all = ids(40)
    await handInOffline(phone, all)
    for (const id of all.slice(1, 13)) phone.server.poison.set(id, "http_500")
    expect(await phone.queue.flush()).toMatchObject({ synced: 28, pending: 12 })
  })

  test("des copies en 500 plus nombreuses que la limite n'empêchent pas les autres de partir au prochain envoi", async () => {
    const phone = setUp()
    const all = ids(40)
    await handInOffline(phone, all)
    for (const id of all.slice(0, 12)) phone.server.poison.set(id, "http_500")
    await phone.queue.flush()
    expect(await phone.queue.flush()).toMatchObject({ pending: 12 })
  })
})

describe("le rangement", () => {
  test("une réponse impossible à noter laisse la copie en attente ; elle repart et devient synced", async () => {
    const phone = setUp()
    await handInOffline(phone, ["a", "b"])
    const update = phone.store.update?.bind(phone.store)
    let failures = 1
    const queue = createCopyQueue({
      store: {
        ...phone.store,
        update: async (id, change) => {
          if (failures-- > 0) throw new Error("disque plein")
          await update?.(id, change)
        },
      },
      send: phone.server.send(),
      studentId: () => "awa",
      trace: (event) => phone.events.push(event),
    })
    expect(await queue.flush()).toEqual({ synced: 1, rejected: 0, pending: 1, error: "storage" })
    expect(phone.traced("synced")).toEqual(["b"])
    expect(await queue.flush()).toEqual({ synced: 1, rejected: 0, pending: 0, error: null })
    expect(phone.server.received.size).toBe(2)
  })

  test("un rangement illisible se dit « storage », avec le dernier compte connu", async () => {
    const phone = setUp()
    await handInOffline(phone, ["a", "b"])
    const queue = phone.queue
    phone.store.readAll = () => Promise.reject(new Error("base fermée"))
    expect(await queue.flush()).toEqual({ synced: 0, rejected: 0, pending: 2, error: "storage" })
  })

  test("si seul le compte final échoue, le bilan le dit", async () => {
    const phone = setUp()
    await handInOffline(phone, ["a"])
    const { readAll } = phone.store
    let reads = 0
    phone.store.readAll = () => (++reads === 1 ? readAll() : Promise.reject(new Error("base fermée")))
    expect(await phone.queue.flush()).toMatchObject({ synced: 1, error: "storage" })
  })

  test("un enregistrement illisible est signalé et ne bloque pas les autres", async () => {
    const phone = setUp()
    await handInOffline(phone, ["a"])
    phone.store.disk.corrupt.add("abîmée")
    expect(await phone.queue.flush()).toEqual({ synced: 1, rejected: 0, pending: 0, error: "corrupt" })
    expect(phone.events.at(-1)).toEqual({ event: "queue", pending: 0, error: "corrupt" })
  })

  test("« synced » noté par l'autre contexte pendant l'envoi n'est jamais remplacé, ni tracé deux fois", async () => {
    const phone = setUp()
    await handInOffline(phone, ["a"])
    const queue = createCopyQueue({
      store: phone.store,
      send: async () => {
        await phone.queue.flush()
        return [rejected("a", "expired")]
      },
      studentId: () => "awa",
      trace: (event) => phone.events.push(event),
    })
    expect(await queue.flush()).toEqual({ synced: 0, rejected: 0, pending: 0, error: null })
    expect(phone.status("a")).toBe("synced")
    expect(phone.traced("synced")).toEqual(["a"])
    expect(phone.traced("rejected")).toEqual([])
  })
})

describe("le téléphone partagé", () => {
  test("seules les copies du compte connecté partent", async () => {
    const phone = setUp()
    await handInOffline(phone, ["a"])
    phone.account.id = phone.server.cookie = "koffi"
    await phone.queue.handIn(paper("k"))
    expect(await phone.queue.flush()).toMatchObject({ pending: 0, error: null })
    expect([...phone.server.received.keys()]).toEqual(["k"])
    expect(phone.status("a")).toBe("pending")
  })

  test("déconnexion pendant l'envoi : la réponse n'est pas notée, rien d'autre ne part, tout repart au retour", async () => {
    const phone = setUp()
    await handInOffline(phone, ids(45))
    const queue = createCopyQueue({
      store: phone.store,
      send: async (student, copies) => {
        const results = await phone.server.send()(student, copies)
        phone.account.id = null
        return results
      },
      studentId: () => phone.account.id,
      trace: () => undefined,
    })
    expect(await queue.flush()).toEqual({ synced: 0, rejected: 0, pending: 0, error: "account_changed" })
    expect(phone.server.requests).toHaveLength(1)
    expect(ids(45).every((id) => phone.status(id) === "pending")).toBe(true)

    phone.account.id = "awa"
    expect(await phone.queue.flush()).toMatchObject({ synced: 45, pending: 0 })
    expect(phone.server.received.size).toBe(45)
  })

  test("déconnexion pendant l'attente du verrou : rien ne part", async () => {
    const lock = gate()
    const phone = setUp({
      exclusive: async (run) => {
        await lock.opened
        return run()
      },
    })
    await phone.queue.handIn(paper("a"))
    phone.account.id = null
    lock.open()
    expect(await phone.queue.flush()).toMatchObject({ synced: 0, pending: 0 })
    expect(phone.server.requests).toEqual([])
    expect(phone.status("a")).toBe("pending")
  })

  test("409 : le cookie est celui d'un autre ; tout est gardé, sans boucle", async () => {
    const phone = setUp()
    await handInOffline(phone, ["a"])
    phone.server.cookie = "koffi"
    expect(await phone.queue.flush()).toEqual({ synced: 0, rejected: 0, pending: 1, error: "account_changed" })
    expect(phone.server.requests).toHaveLength(1)
  })

  test("l'élève suivant se connecte pendant l'envoi : ses copies partent sans attendre", async () => {
    const phone = setUp()
    await handInOffline(phone, ["a"])
    phone.account.id = "koffi"
    await handInOffline(phone, ["k"])
    phone.account.id = "awa"
    let first = true
    const queue = createCopyQueue({
      store: phone.store,
      send: async (student, copies) => {
        const results = await phone.server.send()(student, copies)
        if (first) phone.account.id = phone.server.cookie = "koffi"
        first = false
        return results
      },
      studentId: () => phone.account.id,
      trace: () => undefined,
    })
    expect(await queue.flush()).toEqual({ synced: 1, rejected: 0, pending: 0, error: null })
    expect(phone.status("k")).toBe("synced")
    expect(phone.status("a")).toBe("pending")
  })
})
