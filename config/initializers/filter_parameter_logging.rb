# Be sure to restart your server when you modify this file.

# Configure parameters to be partially matched (e.g. passw matches password) and filtered from the log file.
# Use this to limit dissemination of sensitive information.
# See the ActiveSupport::ParameterFilter documentation for supported notations and behaviors.
Rails.application.config.filter_parameters += [
  :phone, :revision_attempt,
  :passw, :contact, /\Apin/, :email, :secret, :token, :_key, :crypt, :salt, :certificate, :otp, :ssn, :cvv, :cvc,
  # PIN, recovery and backup codes, second factor, invitation token, join code (ADR-0031, 0032, 0038, 0041, 0050).
  :pin, :pin_confirmation, :new_pin, :code, :backup_code,
  # Web Push subscription: the address and the keys identify a browser (notifications-push). Anchored: `auth` would match `author`.
  /\Aendpoint\z/, /\Ap256dh\z/, /\Aauth\z/,
  # Interview notes written by the team about a person (utilisateurs-et-entretiens).
  :notes
]
