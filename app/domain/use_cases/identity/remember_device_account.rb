# 🧠 DOMAINE · UseCases::Identity::RememberDeviceAccount
# Rôle : retient le compte de la session complète sur cet appareil ; tire un jeton au besoin, la base n'en garde que le haché
# ADR  : XXXX appareil reconnu (§4.1, §4.3)
module UseCases
  module Identity
    class RememberDeviceAccount
      def initialize(devices:, digest_key:, clock:)
        @devices = devices
        @digest_key = digest_key
        @clock = clock
      end

      # token : le jeton d'appareil en clair du cookie, ou nil (premier passage). → success(token) que le contrôleur pose dans le cookie
      def call(token:, user_id:)
        token = Entities::Identity::SecretDigest.generate_token if token.to_s.empty?
        @devices.remember(token_digest: Entities::Identity::SecretDigest.hmac(token, key: @digest_key), user_id:, at: @clock.now)
        Shared::Result.success(token)
      end
    end
  end
end
