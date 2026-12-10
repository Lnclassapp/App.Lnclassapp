# 🧠 DOMAINE · Ports::Analytics::UserInterviewPort
# Rôle : contrat de lecture et d'écriture du suivi d'entretien d'un utilisateur (une ligne par utilisateur)
# ADR  : XXXX (temps passé et suivi des entretiens)
module Ports
  module Analytics
    module UserInterviewPort
      # → Entities::Analytics::UserInterview | nil
      def find(user_id:)
        raise NotImplementedError, "#{self.class} doit implémenter #find"
      end

      # → Entities::Analytics::UserInterview (créé ou mis à jour)
      def save(interview:)
        raise NotImplementedError, "#{self.class} doit implémenter #save"
      end
    end
  end
end
