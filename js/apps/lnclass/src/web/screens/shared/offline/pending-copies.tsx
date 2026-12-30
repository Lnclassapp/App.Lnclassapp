import messages from "#i18n/generated/shared/offline.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { Icon } from "#web/components/icon.tsx"
import { gradeOrRedo } from "../../assessment/badges-helper.ts"
import { type Queue, useQueue } from "../../offline/use-queue.ts"

const t = scope(messages, "offline.queue")

/** « Copies à envoyer » de l'accueil élève : caché tant que la file du téléphone est vide. Le serveur ne la lit jamais. */
export function PendingCopies() {
  const { dismiss, ...queue } = useQueue()
  return <CopyQueue {...queue} onDismiss={dismiss} />
}

export function CopyQueue({ pending, sending, failed, sent, rejected, onDismiss }: Queue & { onDismiss: (id: string) => unknown }) {
  return (
    <div id="offline_queue" hidden={pending + sent.length + rejected.length === 0} className="space-y-3" aria-live="polite">
      <p className="flex items-center gap-2 text-sm text-ink" hidden={pending === 0}>
        <Icon name="arrow-up-tray" size="sm" />
        <span>{pending > 0 && (sending ? t(".sending") : t(".pending", { count: pending }))}</span>
      </p>
      {/* Dit tant que des copies attendent : rien n'est perdu, l'envoi sera retenté. */}
      <p className="text-sm text-warning" role="alert" hidden={!failed || pending === 0}>
        {failed && pending > 0 && t(".send_failed")}
      </p>
      <div className="space-y-1 text-sm text-ink" role="status" hidden={sent.length === 0}>
        {sent.map((grade, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: la liste ne fait que s'allonger
          <p key={index}>{t(".synced", { grade: gradeOrRedo(grade) })}</p>
        ))}
      </div>
      <ul className="space-y-2" hidden={rejected.length === 0}>
        {rejected.map(({ id, reason, title }) => (
          <li
            key={id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-card bg-warning-soft px-4 py-3 text-sm text-warning"
          >
            <div className="space-y-1">
              <p>{t.maybe(`.rejected.${reason}`) ?? t(".rejected.invalid")}</p>
              <p className="font-medium">{title}</p>
            </div>
            <Button variant="ghost" size="sm" className="min-h-tap" onClick={() => onDismiss(id)}>
              {t(".dismiss")}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  )
}
