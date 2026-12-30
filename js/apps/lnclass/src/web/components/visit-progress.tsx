import { useRouterState } from "@tanstack/react-router"
import { useEffect, useState } from "react"

const DELAY = 500

/** Le filet de Turbo : une page qui tarde plus d'une demi-seconde montre qu'elle arrive. */
export function VisitProgress() {
  const visiting = useRouterState({
    select: ({ status, location, resolvedLocation }) => status === "pending" && location.href !== resolvedLocation?.href,
  })
  const [late, setLate] = useState(false)
  useEffect(() => {
    if (!visiting) return
    const timer = setTimeout(() => setLate(true), DELAY)
    return () => {
      clearTimeout(timer)
      setLate(false)
    }
  }, [visiting])
  return late && <div className="fixed inset-x-0 top-0 z-50 h-1 animate-pulse bg-brand" aria-hidden="true" />
}
