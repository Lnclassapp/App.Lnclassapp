import { expect, test } from "vitest"
import { StudentArrivalChannel } from "../../../src/classroom/entities/student-arrival-channel.ts"

test("trois voies ; « code » s'écrit de nouveau (ADR code-de-classe §4.6)", () => {
  expect(StudentArrivalChannel).toEqual({ ALL: ["standard", "link", "code"], WRITABLE: ["standard", "link", "code"] })
})
