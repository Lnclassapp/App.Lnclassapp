# Écrit vectors.json : des valeurs produites par le vrai Rails, que Node doit relire. Voir README.md.
require_relative "web"
require "globalid"
require "active_support/testing/time_helpers"

E = ActiveRecord::Encryption
KEYS = Rails.application.key_generator
NOW = Time.utc(2026, 12, 28, 12)
FAR = Time.utc(2099, 1, 1)

# Les cookies passent par la vraie pile de Rails, pas par MessageVerifier seul.
def cookies(expires: FAR)
  request = ActionDispatch::Request.new(Rails.application.env_config.merge(Rack::MockRequest.env_for("/")))
  yield request.cookie_jar, expires
  headers = Rack::Response.new.tap { request.cookie_jar.write(it) }.headers["set-cookie"]
  Array(headers).flat_map { it.split("\n") }.to_h { it.split(";").first.split("=", 2) }
end

def encrypted(value, deterministic: false, passwords: nil, references: false)
  E.config.store_key_references = references
  provider = deterministic ? E::DeterministicKeyProvider.new(E.config.deterministic_key) : E::DerivedSecretKeyProvider.new(passwords || E.config.primary_key)
  E::Encryptor.new.encrypt(value, key_provider: provider, cipher_options: { deterministic: })
ensure
  E.config.store_key_references = false
end

vectors = { rails: Rails.version, secret_key_base: CompatApp::FAKE_SECRET_KEY_BASE, encryption: CompatApp::FAKE_ENCRYPTION, now: NOW.iso8601(3) }

vectors[:cookies] = {
  values: { session_token: "jeton-de-session_AZ09", device_token: "appareil-Aé/+=", lnc_origin: { "v" => "0b1e8c0e", "s" => "direct<&>", "c" => nil },
            pending: "CODE<&>é", guest: "PubLicId000014" },
  raw: cookies do |jar, expires|
    jar.signed.permanent[:session_token] = { value: "jeton-de-session_AZ09", httponly: true }
    jar.signed[:device_token] = { value: "appareil-Aé/+=", expires: }
    jar.signed[:lnc_origin] = { value: { "v" => "0b1e8c0e", "s" => "direct<&>", "c" => nil }, expires: }
    jar.encrypted[:pending] = { value: "CODE<&>é", expires: }
    jar.encrypted[:guest] = "PubLicId000014"
  end,
  expired: cookies(expires: Time.utc(2020)) do |jar, expires|
    jar.signed[:device_token] = { value: "x", expires: }
    jar.encrypted[:pending] = { value: "x", expires: }
  end
}

digest_key = KEYS.generate_key("lnclass-secrets")
vectors[:digest] = { token: "jeton-é", hex: Entities::Identity::SecretDigest.hmac("jeton-é", key: digest_key),
                     user_id: 1234, offline_key: Object.new.extend(OfflineHelper).offline_key_for(1234) }

revision = Rails.application.message_verifier(:revision_attempt)
urlsafe = ActiveSupport::MessageVerifier.new(KEYS.generate_key("revision_attempt"), url_safe: true)
odd = "ÿþý>>>???~~~" * 4 # donne « - » et « _ » en base64url
vectors[:verifier] = {
  value: { "visitor_id" => "é<&>", "n" => 3 }, odd:,
  token: revision.generate({ "visitor_id" => "é<&>", "n" => 3 }, purpose: :revision_attempt, expires_at: FAR),
  url_safe: urlsafe.generate(odd, purpose: :revision_attempt, expires_at: FAR),
  forever: revision.generate("sans-fin", purpose: :revision_attempt),
  expired: revision.generate("x", purpose: :revision_attempt, expires_at: Time.utc(2020)),
  no_purpose: revision.generate("x"),
  signed_global_id: GlobalID::Verifier.new(KEYS.generate_key("signed_global_ids")).generate("gid://app-lnclassapp/Orm::ArticleImage/12", purpose: "attachable")
}

signer = Repositories::Assessment::OfflinePackSigner.new
sign = ->(at) { signer.sign(student_id: 9, exercise_id: 42, digest: "0123456789abcdef", issued_at: at) }
Object.new.extend(ActiveSupport::Testing::TimeHelpers).then do |clock|
  clock.travel_to(NOW) { vectors[:offline_pack] = sign.call(NOW) }
end

base32 = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP".encode("US-ASCII")
long = "é<&>" * 100
random = "0f9c" * 36 # 144 octets : juste au-dessus du seuil de compression
vectors[:active_record] = {
  card: { clear: "ABCD2345WXYZ", stored: encrypted("ABCD2345WXYZ", deterministic: true) },
  accent: { clear: "é-ABCD", stored: encrypted("é-ABCD", deterministic: true) },
  edge: { clear: "a" * 140, stored: encrypted("a" * 140, deterministic: true) },
  totp: { clear: base32, stored: encrypted(base32.dup.force_encoding("UTF-8")) },
  # ROTP::Base32.random rend une chaîne ASCII-8BIT : Rails ajoute alors l'en-tête « e ».
  binary: { clear: base32, stored: encrypted(base32.b) },
  ascii: { clear: base32, stored: encrypted(base32) },
  long: { clear: long, stored: encrypted(long) },
  just_above: { clear: random, stored: encrypted(random) },
  rotated: { passwords: %w[ancienne nouvelle], old: encrypted("vieux", passwords: %w[ancienne]), new: encrypted("neuf", passwords: %w[ancienne nouvelle]),
             referenced: encrypted("range", passwords: %w[ancienne nouvelle], references: true) }
}

# Une page, puis un envoi : la session, le jeton CSRF et le flash tels que Rails les écrit.
site = Rack::MockRequest.new(Rails.application)
session_of = ->(response) { Array(response["set-cookie"]).join("\n")[/_app_lnclassapp_session=([^;]+)/, 1] }
page = site.get("https://exemple.test/form")
tokens = page.body.scan(/name="(?:csrf-token" content|authenticity_token" value)="([^"]+)"/).flatten
sent = site.post("https://exemple.test/forms", params: { authenticity_token: tokens[0] }, "HTTP_COOKIE" => "_app_lnclassapp_session=#{session_of.call(page)}")
raise "page inattendue" unless tokens.size == 3 && sent.status == 200
vectors[:csrf] = { session: session_of.call(page), meta: tokens[0], post_form: tokens[1], patch_form: tokens[2], session_with_flash: session_of.call(sent), notice: "Écrit par <Rails>" }

questions = [ { id: 7, kind: "choice", content: "3 < 4 & \"é\" \u2028 5 > 2 </b> \\frac{1}{2}\b\u007f\u0001😀", explanation: nil, points: "0.5",
                answers: [ { position: 1, content: "oui", correct: true } ], display: [ 1, 0 ], "10" => 1, "9" => 2, "É" => 0.25, "z" => 1.5, "\u{1F600}" => 1, "\uFFFD" => 2, "a<b" => -3 } ]
canonical = Queries::Assessment::OfflinePackQuery.canonical(questions)
vectors[:json] = { value: questions, text: canonical.to_json, digest: Queries::Assessment::OfflinePackQuery.digest(questions) }

random = Random.new(1)
seeds = [ 0, 1, 2**32 - 1, 2**32, 2**32 + 5, 2**33, 2**64 + 3, -7, -(2**40) ] + Array.new(300) { random.rand(1..(2**(1 + random.rand(70)))) }
vectors[:shuffles] = seeds.map do |seed|
  ids = (1..random.rand(0..12)).to_a
  { seed: seed.to_s, size: ids.size, out: ids.shuffle(random: Random.new(seed)) }
end
vectors[:big_shuffle] = (1..1000).to_a.shuffle(random: Random.new(42)) # plus de 624 tirages : l'état se renouvelle
vectors[:answers] = Array.new(100) do
  ids = Array.new(random.rand(2..4)) { random.rand(1..9_000_000) }.uniq
  session, question = random.rand(1..(2**40)), random.rand(1..200_000)
  { session: session.to_s, question:, ids:, avoid: ids, out: Entities::Assessment::AnswerShuffle.for(session_id: session, question_id: question, ids:, avoid: ids) }
end

File.write(File.join(__dir__, "vectors.json"), "#{JSON.pretty_generate(vectors)}\n")
puts "vectors.json écrit (Rails #{Rails.version}, Ruby #{RUBY_VERSION})"
