import { useEffect, useState } from "react"
import type { StudyRoomSessionModel } from "#contracts/classroom/study-room-sessions.ts"
import { useRefresh } from "#web/lib/navigation-hooks.ts"

/** Les secondes avant l'ouverture, comptées depuis celles du serveur et non l'horloge du téléphone ; à zéro, la page est relue. */
export function useStudyRoomCountdown(session: Pick<StudyRoomSessionModel, "untilStart">): number {
  const [left, setLeft] = useState(session.untilStart)
  const refresh = useRefresh()
  useEffect(() => {
    const deadline = performance.now() + session.untilStart * 1000
    const tick = () => {
      const rest = Math.max(0, (deadline - performance.now()) / 1000)
      setLeft(rest)
      if (rest > 0) return
      clearInterval(timer)
      void refresh()
    }
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  }, [session, refresh])
  return left
}
