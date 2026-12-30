const ALL = ["whatsapp", "sms", "copy", "native"] as const

export type ShareChannelName = (typeof ALL)[number]

export const ShareChannel = {
  ALL,
  isValid: (channel: string | null): channel is ShareChannelName => (ALL as readonly (string | null)[]).includes(channel),
}
