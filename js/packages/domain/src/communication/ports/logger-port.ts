/** Rails.logger : une ligne technique, jamais montrée ni lue par un utilisateur. */
export interface LoggerPort {
  warn(message: string): void
}
