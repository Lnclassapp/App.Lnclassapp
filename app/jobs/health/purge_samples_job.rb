# 🔌 INFRASTRUCTURE · Health::PurgeSamplesJob
# Rôle : supprime chaque jour les mesures de santé technique de plus de 90 jours (health_samples)
# ADR  : 0155 (§4.1, §6)
module Health
  class PurgeSamplesJob < ApplicationJob
    # Le nombre supprimé est journalisé, zéro compris : une purge muette ne se distingue pas d'une purge qui ne tourne pas.
    def perform
      deleted = SampleStore.new.purge
      Rails.logger.info("[#{self.class.name}] #{deleted} health sample(s) older than 90 days deleted")
      deleted
    end
  end
end
