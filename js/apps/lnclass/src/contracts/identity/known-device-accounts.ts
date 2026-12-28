/** « Oublier cet appareil » : ni lecture ni corps ; la réponse est une redirection vers /login. */
export const knownDeviceAccountPath = (publicId: string): string => `/known_device_accounts/${publicId}`
