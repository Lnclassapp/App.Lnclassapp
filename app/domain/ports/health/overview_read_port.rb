# 🧠 DOMAINE · Ports::Health::OverviewReadPort
# Rôle : contrat de lecture des mesures de santé technique de l'écran « Support et santé » de l'équipe (sept jours)
# ADR  : 0155 (§4.4) · UDR : 0201 (cockpit de l'équipe)
module Ports
  module Health
    module OverviewReadPort
      # `since` : début de la fenêtre (une heure pleine, UTC = Abidjan). Lecture seule, aucune donnée personnelle : des routes nommées, des classes, des comptes.
      # → { first_sample_at: Time | nil (première heure mesurée de toute la table),
      #     screens: [{ key: "contrôleur#action", histogram: Entities::Health::LatencyHistogram }] (écrans servis en GET, toutes les clés mesurées),
      #     requests: Integer, server_errors: Integer (toutes méthodes, fenêtre entière),
      #     failed_jobs: [{ class_name:, count: }] (tâches en échec à traiter maintenant),
      #     push: { statut => Integer } (envois depuis `since`),
      #     nightly_day: Date | nil (dernier jour agrégé), nightly_run_failed: true | false | nil (dernière exécution du cumul nocturne) }
      def facts(since:)
        raise NotImplementedError, "#{self.class} doit implémenter #facts"
      end
    end
  end
end
