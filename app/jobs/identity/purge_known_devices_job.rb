# 🔌 INFRASTRUCTURE · Identity::PurgeKnownDevicesJob
# Rôle : chaque jour, supprime les comptes retenus inutilisés depuis 90 jours et les appareils laissés vides ; trace son échec
# ADR  : XXXX appareil reconnu (§4.6)
module Identity
  class PurgeKnownDevicesJob < ApplicationJob
    # Le nombre supprimé est journalisé, zéro compris. Aucune exception avalée : l'échec est tracé puis relevé, pour que la file le montre.
    def perform
      purged = UseCases::Identity::PurgeKnownDevices.new(devices: Repositories::Identity::KnownDeviceRepository.new)
                                                    .call(at: Time.current).value
      Rails.logger.info("#{purged} known device account(s) purged")
      purged
    rescue StandardError => e
      Rails.logger.error("Identity::PurgeKnownDevicesJob failed: #{e.class}")
      raise
    end
  end
end
