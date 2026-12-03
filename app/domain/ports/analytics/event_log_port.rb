# 🧠 DOMAINE · Ports::Analytics::EventLogPort
# Rôle : contrat du journal d'événements d'usage (ajout seul, doublon ignoré, jamais bloquant pour le geste)
# ADR  : XXXX (journal d'événements)
module Ports
  module Analytics
    # Arguments nommés (test/domain/ports/ports_shape_test.rb) : `record(event: …)`, `record_many(events: …)`.
    module EventLogPort
      # event : Entities::Analytics::Event (nom et propriétés déjà validés). Doublon (name, dedup_key) ignoré.
      # → true si écrit ou déjà présent ; false si l'écriture a échoué (signalée par Rails.error.report, le geste continue)
      def record(event:)
        raise NotImplementedError, "#{self.class} doit implémenter #record"
      end

      # Reprise d'historique : un seul INSERT … ON CONFLICT DO NOTHING pour tout le lot ; une erreur SQL remonte
      # (une reprise ne perd pas de faits en silence). → Integer (lignes réellement écrites, doublons exclus)
      def record_many(events:)
        raise NotImplementedError, "#{self.class} doit implémenter #record_many"
      end
    end
  end
end
