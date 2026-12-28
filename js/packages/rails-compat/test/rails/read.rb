# Relit avec le vrai Rails les valeurs écrites par Node (reçues en JSON sur l'entrée) et rend ce qu'il a lu.
require_relative "app"
require "globalid"

written = JSON.parse($stdin.read)
keys = Rails.application.key_generator

cookie = written["cookies"].map { |name, raw| "#{name}=#{raw}" }.join("; ")
jar = ActionDispatch::Request.new(Rails.application.env_config.merge(Rack::MockRequest.env_for("/", "HTTP_COOKIE" => cookie))).cookie_jar

# Le type d'attribut qu'installe `encrypts`, sans base de données.
type = lambda do |deterministic|
  ActiveRecord::Encryption::EncryptedAttributeType.new(scheme: ActiveRecord::Encryption::Scheme.new(deterministic:))
end
signer = Repositories::Assessment::OfflinePackSigner.new

puts JSON.generate(
  signed: jar.signed[:signed], object: jar.signed[:object], encrypted: jar.encrypted[:encrypted], moved: jar.signed[:moved], expired: jar.signed[:expired],
  verifier: Rails.application.message_verifier(:revision_attempt).verified(written["verifier"], purpose: :revision_attempt),
  global_id: GlobalID::Verifier.new(keys.generate_key("signed_global_ids")).verify(written["global_id"], purpose: "attachable"),
  pack: signer.verify(token: written["pack"])&.slice(:student_id, :exercise_id, :digest),
  old_pack: signer.verify(token: written["old_pack"]), old_pack_expired: signer.expired?(token: written["old_pack"]),
  card: type.call(true).deserialize(written["card"]), card_stored: type.call(true).serialize("ABCD2345WXYZ"),
  totp: type.call(false).deserialize(written["totp"]), long: type.call(false).deserialize(written["long"])
)
