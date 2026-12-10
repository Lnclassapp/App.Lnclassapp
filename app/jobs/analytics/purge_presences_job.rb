# 🔌 INFRASTRUCTURE · Analytics::PurgePresencesJob
# Rôle : efface chaque nuit les lignes de temps passé de plus de 90 jours
# ADR  : XXXX (temps passé et suivi des entretiens) §4
module Analytics
  class PurgePresencesJob < ApplicationJob
    RETENTION_DAYS = 90

    # → le nombre de lignes effacées (journalisé, zéro compris : une tâche muette ne se distingue pas d'une tâche qui ne tourne pas)
    def perform
      erased = Orm::AnalyticsDailyPresence.where(day: ...(Time.current.utc.to_date - RETENTION_DAYS)).delete_all
      Rails.logger.info("analytics presences purge: #{erased} row(s) erased")
      erased
    end
  end
end
