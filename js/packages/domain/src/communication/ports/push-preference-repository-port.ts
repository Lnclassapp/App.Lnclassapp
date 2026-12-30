export interface PushPreferenceRepositoryPort {
  isTurnedOff(input: { userId: number }): Promise<boolean>
  turnOff(input: { userId: number; at: Date }): Promise<void>
  turnOn(input: { userId: number }): Promise<void>
  postponeInvitation(input: { userId: number; untilTime: Date }): Promise<void>
  invitationPostponedUntil(input: { userId: number }): Promise<Date | null>
}
