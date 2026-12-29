import { describe, expect, it } from "vitest"
import { purgedBlobs } from "../lib/databases.ts"
import { effectDifferences, hideFresh, type Row, type Tables, tableChange } from "../lib/effects.ts"

const references = { target: new Map([["copies.session_id", "sessions"]]), last: new Map([["sessions", 10]]) }
const change = (before: Row[], after: Row[]): Tables => ({ copies: tableChange("copies", before, after, references) })
const added = (row: Row): Tables => change([], [{ id: 1, ...row }])

describe("effets sur la base", () => {
  it.each([
    [
      "ids et jetons neufs",
      added({ session_id: 11, public_id: "aaaaaaaaaaaaaa" }),
      change([], [{ id: 9, session_id: 14, public_id: "bbbbbbbbbbbbbb" }]),
      [],
    ],
    ["heure à deux secondes près", added({ created_at: "2026-12-16T10:30:00" }), added({ created_at: "2026-12-16T10:30:02" }), []],
    ["CURRENT_TIMESTAMP de PostgreSQL", added({ created_at: "2026-12-16T10:30:00" }), added({ created_at: new Date().toISOString() }), []],
    [
      "heure fausse",
      added({ at: "2026-12-16T10:30:00" }),
      added({ at: "2026-12-16T11:30:00" }),
      [`copies (ajoutées).at : Rails "2026-12-16T10:30:00", Node "2026-12-16T11:30:00"`],
    ],
    ["ligne ancienne citée", added({ session_id: 3 }), added({ session_id: 4 }), ["copies (ajoutées).session_id : Rails 3, Node 4"]],
    ["jeton absent", added({ token: "abcdefgh" }), added({ token: null }), [`copies (ajoutées).token : Rails "abcdefgh", Node null`]],
    [
      "clé d'un objet",
      added({ data: { a: 1, b: [1, 2] } }),
      added({ data: { b: [1, 3], a: 1 } }),
      ["copies (ajoutées).data.b[1] : Rails 2, Node 3"],
    ],
    ["secret chiffré", added({ secret: '{"p":"a","h":{}}' }), added({ secret: '{"p":"bcd","h":{}}' }), []],
    ["ligne en trop", {}, added({ score: 1 }), ["copies : ajoutées Rails 0, Node 1"]],
    ["ligne effacée d'un seul côté", change([{ id: 1 }], []), {}, ["copies : effacées Rails 1, Node 0"]],
    [
      "colonne modifiée d'un seul côté",
      change([{ id: 1, score: 1 }], [{ id: 1, score: 2 }]),
      {},
      [`copies #1 : modifiée par Rails seul ({"score":2})`],
    ],
  ])("%s", (_, left, right, expected) => expect(effectDifferences(left, right)).toEqual(expected))

  it("lit le fichier qu'une tâche ActiveStorage::PurgeJob effacera", () => {
    const job = (id: number): string => `{"arguments":[{"_aj_globalid":"gid://lnclass/ActiveStorage::Blob/${id}"}]}`
    expect(purgedBlobs(job(41))).toEqual([41])
    expect(purgedBlobs(`{"arguments":[{"_aj_globalid":"gid://lnclass/Orm::User/3"}]}`)).toEqual([])
  })

  it("nomme les valeurs neuves dans une adresse", () => {
    expect(hideFresh(added({ public_id: "abcdefghijklmn" }))("/copies/abcdefghijklmn/fin")).toBe("/copies/‹copies.public_id›/fin")
    expect(hideFresh(added({ code: "E59K8W" }))("Nouveau code : E59-K8W.")).toBe("Nouveau code : ‹copies.code›.")
  })
})
