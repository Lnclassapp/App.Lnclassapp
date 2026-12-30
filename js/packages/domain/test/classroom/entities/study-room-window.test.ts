import { expect, test } from "vitest"
import { StudyRoomWindow } from "../../../src/classroom/entities/study-room-window.ts"

const at = (seconds: number) => new Date(Date.UTC(2026, 11, 8, 10) + seconds * 1000)
const window = new StudyRoomWindow({ startsAt: at(0), endsAt: at(600) })

test("début compris, fin exclue", () => {
  expect([-1, 0, 599, 600].map((seconds) => window.state(at(seconds)))).toEqual(["waiting", "running", "running", "closed"])
  expect([-1, 0, 599, 600].map((seconds) => window.isOpen(at(seconds)))).toEqual([false, true, true, false])
})

test("les secondes restantes jusqu'à l'échéance commune", () => {
  expect([0, 599, 599.5, 700].map((seconds) => window.remaining(at(seconds)))).toEqual([600, 1, 1, 0])
})

test("le temps avant le début", () => {
  expect([-30, 1].map((seconds) => window.untilStart(at(seconds)))).toEqual([30, 0])
})
