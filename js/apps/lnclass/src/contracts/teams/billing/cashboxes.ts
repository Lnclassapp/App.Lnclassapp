export type CashboxRelayModel = {
  publicId: string
  name: string
  issuedCount: number
  activatedCount: number
  cancelledCount: number
  inCirculation: number
  remittedXof: number
  dueXof: number
}
export type CashboxWeekModel = {
  startsOn: string
  endsOn: string
  lines: { name: string; activations: number; commissionXof: number }[]
  totalActivations: number
  totalXof: number
}
export type CashboxSchoolModel = { name: string; subscriptions: number; commissionXof: number }
export type CashboxModel = {
  relays: CashboxRelayModel[]
  lastWeek: CashboxWeekModel
  pastWeeks: CashboxWeekModel[]
  currentWeekActivations: number
  schools: CashboxSchoolModel[]
}
