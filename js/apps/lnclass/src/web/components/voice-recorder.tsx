import { type ChangeEvent, useEffect, useEffectEvent, useRef, useState } from "react"
import { useForm } from "#web/lib/forms.ts"
import { Button } from "./button.tsx"

const MIME_TYPES = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg"]

export type VoiceRecorderProps = {
  /** Le nom du champ de fichier. */
  name?: string
  /** Le préfixe des identifiants. */
  prefix?: string
  maxSeconds?: number
  maxBytes?: number
  /** Le refus du serveur. */
  error?: string | null
  texts: Readonly<
    Record<"hint" | "start" | "max" | "stop" | "send" | "sending" | "retry" | "fallback" | "denied" | "tooBig" | "unsupported", string>
  >
}

const clock = (seconds: number) => [Math.floor(seconds / 60), seconds % 60].map((part) => String(part).padStart(2, "0")).join(":")

/** Le contrôleur `voice-recorder`, dans un `ActionForm` : prêt, en cours, enregistré ; un fichier à choisir si le micro manque. */
export function VoiceRecorder({
  name = "audio",
  prefix = "dictation",
  maxSeconds = 180,
  maxBytes = 10 * 1024 * 1024,
  error,
  texts,
}: VoiceRecorderProps) {
  const [state, setState] = useState<"idle" | "live" | "done">("idle")
  const [supported, setSupported] = useState(true)
  const [fallback, setFallback] = useState(false)
  const [message, setMessage] = useState<string | null>(error ?? null)
  const [elapsed, setElapsed] = useState(0)
  const [preview, setPreview] = useState<string | null>(null)
  const { pending } = useForm()
  const input = useRef<HTMLInputElement>(null)
  const recorder = useRef<MediaRecorder>(null)

  useEffect(() => setMessage(error ?? null), [error])
  useEffect(() => {
    if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setSupported(false)
      setFallback(true)
    }
    return () => {
      const current = recorder.current
      if (!current) return
      current.onstop = null
      if (current.state === "recording") current.stop()
      release(current)
    }
  }, [])
  useEffect(() => (preview ? () => URL.revokeObjectURL(preview) : undefined), [preview])

  const stop = () => {
    const current = recorder.current
    if (!current) return
    if (current.state === "recording") current.stop()
    release(current)
  }
  const tick = useEffectEvent(() => {
    setElapsed(elapsed + 1)
    if (elapsed + 1 >= maxSeconds) stop()
  })
  useEffect(() => {
    if (state !== "live") return
    const ticker = setInterval(() => tick(), 1000)
    return () => clearInterval(ticker)
  }, [state])

  const start = async () => {
    if (recorder.current?.state === "recording") return
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch (refusal) {
      console.warn("micro refusé", refusal)
      setMessage(texts.denied)
      setFallback(true)
      return
    }
    const mimeType = MIME_TYPES.find((type) => MediaRecorder.isTypeSupported(type))
    const current = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
    const chunks: Blob[] = []
    current.ondataavailable = ({ data }) => {
      if (data.size) chunks.push(data)
    }
    current.onstop = () => finish(new Blob(chunks, { type: current.mimeType || "audio/webm;codecs=opus" }))
    recorder.current = current
    setElapsed(0)
    setMessage(null)
    current.start()
    setState("live")
  }
  const finish = (blob: Blob) => {
    if (blob.size > maxBytes) {
      setMessage(texts.tooBig)
      return setState("idle")
    }
    const extension = blob.type.includes("mp4") ? "mp4" : blob.type.includes("ogg") ? "ogg" : "webm"
    const file = new File([blob], `dictation.${extension}`, { type: blob.type })
    const transfer = new DataTransfer()
    transfer.items.add(file)
    if (input.current) input.current.files = transfer.files
    show(file)
  }
  const show = (file: File) => {
    setPreview(URL.createObjectURL(file))
    setState("done")
  }
  const retry = () => {
    if (input.current) input.current.value = ""
    setPreview(null)
    setElapsed(0)
    setMessage(null)
    setState("idle")
  }
  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0]
    if (!file) return
    const refusal = file.size > maxBytes ? texts.tooBig : file.type.startsWith("audio/") ? null : texts.unsupported
    setMessage(refusal)
    if (refusal) event.currentTarget.value = ""
    else show(file)
  }

  return (
    <>
      <p id={`${prefix}-error`} role="alert" hidden={message === null} className="rounded-ln bg-error-soft px-4 py-3 text-sm text-error">
        {message}
      </p>
      <div hidden={!supported || state !== "idle"} className="space-y-3">
        <p className="text-sm text-mute">{texts.hint}</p>
        <Button icon="microphone" full onClick={() => void start()}>
          {texts.start}
        </Button>
      </div>
      <div hidden={state !== "live"} className="flex flex-col items-center gap-4 py-2">
        <div className="flex items-center gap-3">
          <span className="size-3 rounded-full bg-error motion-safe:animate-pulse" aria-hidden="true" />
          <span role="timer" aria-live="off" className="font-display text-2xl">
            {clock(elapsed)}
          </span>
          <span className="text-sm text-mute">{texts.max}</span>
        </div>
        <Button variant="danger" icon="stop" full onClick={stop}>
          {texts.stop}
        </Button>
      </div>
      <div hidden={state !== "done"} className="space-y-3">
        {/* biome-ignore lint/a11y/useMediaCaption: la voix de la personne, qu'elle vient de dicter */}
        <audio controls src={preview ?? undefined} className="w-full" />
        <div className="flex flex-col gap-3 sm:flex-row-reverse">
          <Button type="submit" full>
            {pending ? texts.sending : texts.send}
          </Button>
          <Button variant="ghost" full onClick={retry}>
            {texts.retry}
          </Button>
        </div>
      </div>
      <div hidden={!fallback} className="space-y-2">
        <label htmlFor={`${prefix}-audio`} className="block text-sm font-medium">
          {texts.fallback}
        </label>
        <input
          ref={input}
          type="file"
          name={name}
          id={`${prefix}-audio`}
          accept="audio/*"
          capture
          onChange={pick}
          aria-describedby={`${prefix}-error`}
          className="block w-full text-sm"
        />
      </div>
    </>
  )
}

const release = (recorder: MediaRecorder) => {
  for (const track of recorder.stream.getTracks()) track.stop()
}
