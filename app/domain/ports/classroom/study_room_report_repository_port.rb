# 🧠 DOMAINE · Ports::Classroom::StudyRoomReportRepositoryPort
# Rôle : contrat d'écriture des signalements de messages de la Récré (un par message et par auteur)
# ADR  : 0153
module Ports
  module Classroom
    module StudyRoomReportRepositoryPort
      # Verrouille le message, puis enregistre le signalement ; un second signalement du même auteur ne change rien.
      # → Shared::Result : succès, ou :not_found si le message est absent ou masqué.
      def report(post_id:, reporter_id:)
        raise NotImplementedError, "#{self.class} doit implémenter #report"
      end
    end
  end
end
