// Le serveur, en mémoire : une copie connue rend already_synced, un autre compte rend 409, une panne coupe un lot au milieu.
import { MAX_COPIES_PER_SEND, MAX_SEND_BYTES, RETRYABLE, type SentCopy, type SyncResult } from "@lnclass/trial-contract"
import { type SendCopies, SendError } from "../port.ts"
import { bodyBytes } from "../rules.ts"
import { type Gate, straight } from "./disk.ts"

export class FakeServer {
  /** Le compte du cookie de session ; null : personne (401). */
  cookie: string | null
  readonly received = new Map<string, { student: string; copy: SentCopy }>()
  readonly rejected = new Set<string>()
  readonly requests: { student: string; ids: string[]; bytes: number }[] = []
  /** Fait échouer en `http_…` tout lot qui contient cette copie. */
  readonly poison = new Map<string, `http_${number}`>()
  /** Réponse imposée pour une copie, à la place du rangement ; null : rien sur elle. */
  readonly scripted = new Map<string, SyncResult | null>()

  constructor(cookie: string | null) {
    this.cookie = cookie
  }

  /** Plus de panne : seuls les refus définitifs restent. */
  heal(): void {
    this.poison.clear()
    for (const id of this.scripted.keys()) if (!this.rejected.has(id)) this.scripted.delete(id)
  }

  send(gate: Gate = straight): SendCopies {
    return async (student, copies) => {
      const lost = (): never => {
        throw new SendError("network")
      }
      await gate("server:receive", () => this.#admit(student, copies), { down: lost })
      const results: SyncResult[] = []
      for (const copy of copies) {
        const result = await gate("server:commit", () => this.#commit(student, copy), { down: lost })
        if (result) results.push(result)
      }
      return gate("server:reply", () => results, { lost })
    }
  }

  #admit(student: string, copies: readonly SentCopy[]): void {
    const bytes = bodyBytes(student, copies)
    this.requests.push({ student, ids: copies.map((copy) => copy.client_copy_id), bytes })
    if (this.cookie === null) throw new SendError("auth")
    if (this.cookie !== student) throw new SendError("http_409")
    if (bytes > MAX_SEND_BYTES || copies.length > MAX_COPIES_PER_SEND) throw new SendError("http_413")
    for (const copy of copies) {
      const code = this.poison.get(copy.client_copy_id)
      if (code) throw new SendError(code)
    }
  }

  #commit(student: string, copy: SentCopy): SyncResult | null {
    const id = copy.client_copy_id
    const scripted = this.scripted.get(id)
    if (scripted !== undefined) {
      if (scripted?.status === "rejected" && !RETRYABLE.includes(scripted.reason)) this.rejected.add(id)
      return scripted
    }
    if (this.received.has(id)) return { client_copy_id: id, status: "already_synced", percent: 50 }
    this.received.set(id, { student, copy: structuredClone(copy) })
    return { client_copy_id: id, status: "synced", percent: 50 }
  }
}
