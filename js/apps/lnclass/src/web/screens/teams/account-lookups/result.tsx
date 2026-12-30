import { useState } from "react"
import type { IssuedPinRecoveryCode } from "#contracts/identity/pin-recovery-codes.ts"
import type { LookupAccount } from "#contracts/teams/account-lookups.ts"
import accountLookups from "#i18n/generated/teams/account_lookups.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Avatar } from "#web/components/avatar.tsx"
import { Badge, RoleBadge } from "#web/components/badge.tsx"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import { ModalLink } from "#web/components/frame.tsx"
import { Icon } from "#web/components/icon.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { Code } from "#web/screens/identity/pin-recovery-codes/code.tsx"
import { AccountBlock } from "../deletion-requests/account-block.tsx"

const t = scope(accountLookups, "teams.account_lookups.result")
const teamRoles = scope(accountLookups, "teams.account_lookups.team_roles")

/** Le compte trouvé et les gestes permis à qui cherche (décidés par le serveur) ; aucun sur son propre compte. */
export function Result({ account }: { account: LookupAccount }) {
  return (
    <Card id="account-lookup-result" aria-live="polite">
      <div className="flex items-center gap-4">
        <Avatar name={account.displayName} src={account.photoUrl} size="lg" />
        <div className="min-w-0 flex-1">
          <p className="font-display text-lg leading-tight font-medium text-ink">{account.displayName}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <RoleBadge role={account.role} />
            {account.ownAccount && <Badge tone="info">{t(".own_account")}</Badge>}
          </div>
        </div>
      </div>
      <dl className="mt-5 grid gap-4 border-t border-line pt-4 text-sm sm:grid-cols-2">
        {account.role === "student" && (
          <div>
            <dt className="text-mute">{t(".classroom")}</dt>
            <dd className="mt-0.5 font-medium text-ink">{account.classroomName ?? t(".no_classroom")}</dd>
          </div>
        )}
        {account.role === "team" && (
          <>
            <div>
              <dt className="text-mute">{t(".team_role")}</dt>
              <dd className="mt-0.5 font-medium text-ink">{account.teamRole && teamRoles(`.${account.teamRole}`)}</dd>
            </div>
            <div>
              <dt className="text-mute">{t(".second_factor")}</dt>
              <dd id="account-second-factor" className="mt-1">
                {account.secondFactorConfirmed ? (
                  <Badge tone="success" dot>
                    {t(".second_factor_confirmed")}
                  </Badge>
                ) : (
                  <Badge tone="warning" dot>
                    {t(".second_factor_missing")}
                  </Badge>
                )}
              </dd>
            </div>
          </>
        )}
      </dl>
      {account.ownAccount ? (
        <p className="mt-5 flex items-start gap-2 rounded-ln bg-info-soft px-4 py-3 text-sm text-ink">
          <Icon name="information-circle" variant="mini" size="sm" className="mt-0.5 shrink-0" />
          {t(".own_account_hint")}
        </p>
      ) : (
        <Gestures account={account} />
      )}
    </Card>
  )
}

function Gestures({ account }: { account: LookupAccount }) {
  const { publicId, displayName, canIssueCode, canResetSecondFactor, canDelete } = account
  const [issued, setIssued] = useState<IssuedPinRecoveryCode | null>(null)
  if (!canIssueCode && !canResetSecondFactor && !canDelete) return null
  return (
    <>
      {canDelete && (
        <div className="mt-5 border-t border-line pt-4">
          <AccountBlock account={account} />
        </div>
      )}
      <div className="mt-5 flex flex-col gap-3 border-t border-line pt-4 sm:flex-row sm:flex-wrap">
        {canIssueCode && (
          <ActionForm<IssuedPinRecoveryCode>
            action={`/accounts/${publicId}/pin-recovery-codes`}
            id="pin-recovery-code-form"
            onSuccess={(code) => {
              setIssued(code)
              return false
            }}
          >
            <Button type="submit" icon="key" full>
              {t(".issue_code")}
            </Button>
          </ActionForm>
        )}
        {canResetSecondFactor && (
          <Modal
            title={t(".reset_title", { name: displayName })}
            id="reset-second-factor-modal"
            size="sm"
            trigger={t(".reset_second_factor")}
            triggerIcon="arrow-path"
            footer={
              <>
                <ModalClose variant="secondary">{t(".cancel")}</ModalClose>
                <ActionForm action={`/teams/members/${publicId}/second-factor-reset`} id="second-factor-reset-form">
                  <Button type="submit" variant="danger" icon="arrow-path" full>
                    {t(".confirm_reset")}
                  </Button>
                </ActionForm>
              </>
            }
          >
            <p className="text-sm text-mute">{t(".reset_body")}</p>
          </Modal>
        )}
        {canDelete && (
          <ModalLink href={`/teams/accounts/${publicId}/deletion/new`} className="ui-button ui-button-secondary ui-button-md">
            <Icon name="trash" />
            {t(".delete_account")}
          </ModalLink>
        )}
      </div>
      {issued && <Code issued={issued} onClose={() => setIssued(null)} />}
    </>
  )
}
