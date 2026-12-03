# 🧠 DOMAINE · UseCases::Identity::AuthenticateOnKnownDevice
# Rôle : connexion par le seul code sur un appareil reconnu : retrouve le numéro du compte parmi ceux de CET appareil, puis délègue à Authenticate
# ADR  : 0050, XXXX appareil reconnu (§4.5)
module UseCases
  module Identity
    class AuthenticateOnKnownDevice
      def initialize(devices:, authenticate:, digest_key:, clock:)
        @devices = devices
        @authenticate = authenticate
        @digest_key = digest_key
        @clock = clock
      end

      # → comme Authenticate (verrou par compte, message unique) ; un public_id étranger à l'appareil, ou l'absence de jeton,
      #   répond comme un code faux : Authenticate::INVALID, sans rien compter contre un compte.
      def call(token:, public_id:, pin:, ip:, user_agent:, client: "web")
        contact = contact_for(token, public_id)
        return Shared::Result.failure(:invalid, errors: Authenticate::INVALID) if contact.nil?

        @authenticate.call(dto: Dtos::Identity::CredentialsInput.new(contact:, pin:, ip:, user_agent:, client:))
      end

      private

      def contact_for(token, public_id)
        return if token.to_s.empty? || public_id.to_s.empty?

        @devices.contact_for(token_digest: Entities::Identity::SecretDigest.hmac(token, key: @digest_key), public_id:, at: @clock.now)
      end
    end
  end
end
