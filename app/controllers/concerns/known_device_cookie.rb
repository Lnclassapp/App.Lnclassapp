# 🌐 DELIVERY · KnownDeviceCookie — le jeton d'appareil reconnu, dans un cookie signé
# Rôle : lit, pose et efface `device_token` ; la base ne garde que son haché HMAC (comme sessions.token_digest), jamais le numéro
# ADR  : XXXX appareil reconnu (§4.1, §6)
module KnownDeviceCookie
  extend ActiveSupport::Concern

  DEVICE_COOKIE = :device_token

  private

  # → String | nil ; nil si absent ou falsifié (la signature ne se vérifie pas)
  def known_device_token = cookies.signed[DEVICE_COOKIE].presence

  # → String | nil ; le haché que le repository cherche en base
  def known_device_digest
    token = known_device_token
    Entities::Identity::SecretDigest.hmac(token, key: secret_digest_key) if token
  end

  def remember_known_device_token(token)
    cookies.signed[DEVICE_COOKIE] = {
      value: token, expires: 1.year.from_now, httponly: true, same_site: :lax, secure: !Rails.env.local?
    }
  end

  def clear_known_device_token = cookies.delete(DEVICE_COOKIE)

  def secret_digest_key = Rails.application.key_generator.generate_key("lnclass-secrets")
end
