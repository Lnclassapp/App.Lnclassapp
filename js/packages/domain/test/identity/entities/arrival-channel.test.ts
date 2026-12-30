import { expect, test } from "vitest"
import { ArrivalChannel } from "../../../src/identity/entities/arrival-channel.ts"

test("cinq voies se lisent, quatre s'écrivent ; « code » ne s'écrit plus (ADR-0083 §4.2)", () => {
  expect(ArrivalChannel.ALL).toEqual(["standard", "colleague", "direction", "team", "code"])
  expect(ArrivalChannel.WRITABLE).toEqual(["standard", "colleague", "direction", "team"])
})
