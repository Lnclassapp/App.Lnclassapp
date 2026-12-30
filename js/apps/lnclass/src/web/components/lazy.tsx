import { type ReactNode, useCallback, useEffect, useRef, useState } from "react"
import { callApi, redirectOf, ScreenError } from "#web/lib/api.ts"
import { useVisit } from "#web/lib/navigation-hooks.ts"
import { SIGN_IN_PATH } from "#web/lib/paths.ts"
import { ErrorState, LoadingState } from "./states.tsx"

export type Model<T> = { data: T | null; status: number | null; loading: boolean; reload(): void }

/** Lit un modèle une fois la page affichée ; `reload` le relit. */
export function useModel<T>(path: string): Model<T> {
  const [reply, setReply] = useState<{ data: T | null; status: number | null }>({ data: null, status: null })
  const [loading, setLoading] = useState(true)
  const [turn, setTurn] = useState(0)
  const visit = useVisit()
  const visitTo = useRef(visit)
  visitTo.current = visit

  // biome-ignore lint/correctness/useExhaustiveDependencies: `turn` relance la lecture
  useEffect(() => {
    const abort = new AbortController()
    setLoading(true)
    callApi(path, { signal: abort.signal })
      .then(({ ok, status, body }) => {
        const target = redirectOf(body) ?? (status === 401 ? SIGN_IN_PATH : null)
        if (target) return void visitTo.current(target, { top: true })
        setReply((before) => ({ data: ok ? (body as T) : before.data, status: ok ? null : status }))
      })
      .catch((error: unknown) => {
        if (abort.signal.aborted) return
        if (!(error instanceof ScreenError)) throw error
        setReply((before) => ({ ...before, status: error.status }))
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false)
      })
    return () => abort.abort()
  }, [path, turn])
  return { ...reply, loading, reload: useCallback(() => setTurn((current) => current + 1), []) }
}

type LazyProps<T> = {
  /** L'adresse du morceau, comme `src:` d'un cadre paresseux de Rails. */
  path: string
  /** Ce que le cadre montre avant sa réponse ; `null` : rien. */
  loading?: ReactNode
  error?: (reload: () => void) => ReactNode
  id?: string
  className?: string
  children: (model: T, reload: () => void) => ReactNode
}

/** `turbo_frame_tag … src:, loading: :lazy` : un morceau d'écran lu après la page, à la première apparition ; jamais dans le rendu serveur. */
export function Lazy<T>({ id, className, ...props }: LazyProps<T>) {
  const box = useRef<HTMLDivElement>(null)
  const [seen, setSeen] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!box.current) return
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) setSeen(true)
    })
    observer.observe(box.current)
    return () => observer.disconnect()
  }, [])
  return (
    <div id={id} ref={box} className={className} aria-busy={busy || undefined}>
      {seen ? <Loaded {...props} onBusy={setBusy} /> : waiting(props.loading)}
    </div>
  )
}

function Loaded<T>({ path, loading, error, onBusy, children }: LazyProps<T> & { onBusy: (busy: boolean) => void }) {
  const { data, status, loading: isReading, reload } = useModel<T>(path)
  // `aria-busy`, comme un cadre de Turbo : l'écran peut griser le morceau pendant la lecture.
  useEffect(() => onBusy(isReading), [onBusy, isReading])
  if (data !== null) return children(data, reload)
  if (status !== null) return error ? error(reload) : <ErrorState onRetry={reload} />
  return waiting(loading)
}

/** `loading={null}` : un cadre vide en attendant, comme Rails ; sans `loading`, le squelette. */
const waiting = (loading: ReactNode) => (loading === undefined ? <LoadingState variant="skeleton" /> : loading)
