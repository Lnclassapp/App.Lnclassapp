# 🧠 DOMAINE · UseCases::Identity::ForgetDeviceAccount
# Rôle : « Oublier cet appareil » : retire le compte affiché seul ; l'appareil disparaît avec son dernier compte
# ADR  : XXXX appareil reconnu (§4.6)
module UseCases
  module Identity
    class ForgetDeviceAccount
      def initialize(devices:, digest_key:)
        @devices = devices
        @digest_key = digest_key
      end

      # → success(nombre de comptes restants sur l'appareil) ; 0 sans jeton
      def call(token:, public_id:)
        return Shared::Result.success(0) if token.to_s.empty?

        Shared::Result.success(@devices.forget(token_digest: Entities::Identity::SecretDigest.hmac(token, key: @digest_key), public_id:))
      end
    end
  end
end
