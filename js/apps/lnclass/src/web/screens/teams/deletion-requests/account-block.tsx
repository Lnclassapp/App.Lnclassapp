import { useEffect, useState } from "react"
import type { DeletionRequestBlockModel } from "#contracts/teams/deletion-requests.ts"
import deletionRequests from "#i18n/generated/teams/deletion_requests.ts"
import { l, scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import { ModalLink } from "#web/components/frame.tsx"
import { Icon } from "#web/components/icon.tsx"
import { ErrorState, LoadingState } from "#web/components/states.tsx"
import { callApi, ScreenError } from "#web/lib/api.ts"
import { useRefresh } from "#web/lib/navigation-hooks.ts"
import { Due } from "./due.tsx"

const t = scope(deletionRequests, "teams.deletion_requests.account_block")

type Account = { readonly publicId: string }

/** La demande de suppression dans la fiche d'un compte élève (admin), chargée après la page et relue avec elle. */
export function AccountBlock({ account }: { account: Account }) {
  const [block, setBlock] = useState<DeletionRequestBlockModel | "failed" | null>(null)
  const refresh = useRefresh()
  // Un nouvel objet à chaque relecture de la page (demande enregistrée ou annulée) : le bloc se relit alors aussi.
  useEffect(() => {
    const abort = new AbortController()
    callApi(`/teams/accounts/${account.publicId}/deletion-request`, { signal: abort.signal }).then(
      ({ ok, body }) => !abort.signal.aborted && setBlock(ok ? (body as DeletionRequestBlockModel) : "failed"),
      (error: unknown) => {
        if (abort.signal.aborted) return
        if (!(error instanceof ScreenError)) throw error
        setBlock("failed")
      },
    )
    return () => abort.abort()
  }, [account])

  return (
    <div id="account_deletion_request" className="block">
      {block === null ? (
        <LoadingState variant="skeleton" lines={1} />
      ) : block === "failed" ? (
        <ErrorState onRetry={() => void refresh()} />
      ) : (
        <Block {...block} publicId={account.publicId} />
      )}
    </div>
  )
}

/** Sans demande, « Enregistrer une demande de suppression » ; en attente, « Demande reçue le … » et « Annuler la demande ». */
export function Block({ request, publicId }: DeletionRequestBlockModel & Account) {
  const path = `/teams/accounts/${publicId}/deletion-request`
  if (!request)
    return (
      <ModalLink href={`${path}/new`} className="ui-button ui-button-secondary ui-button-md">
        <Icon name="inbox-arrow-down" />
        {t(".record")}
      </ModalLink>
    )
  return (
    <div id="account-deletion-request-pending" className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="font-medium text-ink">{t(".received", { date: l(request.requestedOn, "due_short") })}</p>
        <div className="mt-1.5">
          <Due dueOn={request.dueOn} stage={request.stage} />
        </div>
      </div>
      <ActionForm action={path} method="delete" id="deletion-request-cancel-form">
        <Button type="submit" variant="ghost" size="sm" icon="x-mark" full>
          {t(".cancel")}
        </Button>
      </ActionForm>
    </div>
  )
}
