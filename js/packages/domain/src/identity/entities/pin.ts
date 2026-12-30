const FORMAT = /^\d{4}$/

export const Pin = {
  FORMAT,
  isValid: (raw: unknown): raw is string => typeof raw === "string" && FORMAT.test(raw),
}
