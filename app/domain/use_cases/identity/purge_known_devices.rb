# 🧠 DOMAINE · UseCases::Identity::PurgeKnownDevices
# Rôle : supprime les comptes retenus inutilisés depuis 90 jours, puis les appareils laissés vides
# ADR  : XXXX appareil reconnu (§4.6)
module UseCases
  module Identity
    class PurgeKnownDevices
      def initialize(devices:)
        @devices = devices
      end

      # → success(nombre de comptes supprimés)
      def call(at:) = Shared::Result.success(@devices.purge_expired(at:))
    end
  end
end
