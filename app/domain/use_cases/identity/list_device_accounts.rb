# 🧠 DOMAINE · UseCases::Identity::ListDeviceAccounts
# Rôle : les comptes retenus sur l'appareil du jeton (prénom et numéro masqué seulement), le plus récent d'abord
# ADR  : XXXX appareil reconnu (§4.2, §4.4)
module UseCases
  module Identity
    class ListDeviceAccounts
      def initialize(devices:, digest_key:, clock:)
        @devices = devices
        @digest_key = digest_key
        @clock = clock
      end

      # → success(Entities::Identity::KnownDevice | nil) ; nil sans jeton, jeton inconnu ou sans compte valide
      def call(token:)
        return Shared::Result.success(nil) if token.to_s.empty?

        digest = Entities::Identity::SecretDigest.hmac(token, key: @digest_key)
        Shared::Result.success(@devices.find_by_token_digest(token_digest: digest, at: @clock.now))
      end
    end
  end
end
