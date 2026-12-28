import { expect, it } from "vitest"
import { Assignable } from "../../../src/classroom/entities/assignable.ts"
import { ResolvedAssignable } from "../../../src/classroom/ports/assignment-repository-port.ts"

it.each([
  { status: "published", parentsPublished: true, readable: true },
  { status: "published", parentsPublished: false, readable: false },
  { status: "draft", parentsPublished: true, readable: false },
])(
  "une ressource est lisible si elle et ses parents sont publiés : $status, $parentsPublished",
  ({ status, parentsPublished, readable }) => {
    const assignable = new Assignable({ type: "Exercise", id: 1, key: "Xy12ab" })
    const resolved = new ResolvedAssignable({ assignable, status, parentsPublished, courseLevel: { levelId: 6, seriesId: null } })
    expect(resolved.isReadable).toBe(readable)
  },
)
