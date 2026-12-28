/** Un abonnement Web Push d'un navigateur : adresse et deux clés, rien d'autre. */
export class PushSubscription {
  readonly id: number | null
  readonly userId: number
  readonly sessionId: number | null
  readonly endpoint: string
  readonly p256dh: string
  readonly auth: string
  readonly lastSuccessAt: Date | null
  readonly failureCount: number

  constructor(fields: {
    id?: number | null
    userId: number
    sessionId?: number | null
    endpoint: string
    p256dh: string
    auth: string
    lastSuccessAt?: Date | null
    failureCount?: number
  }) {
    this.id = fields.id ?? null
    this.userId = fields.userId
    this.sessionId = fields.sessionId ?? null
    this.endpoint = fields.endpoint
    this.p256dh = fields.p256dh
    this.auth = fields.auth
    this.lastSuccessAt = fields.lastSuccessAt ?? null
    this.failureCount = fields.failureCount ?? 0
  }
}
