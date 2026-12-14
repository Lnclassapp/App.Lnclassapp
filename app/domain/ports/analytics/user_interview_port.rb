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

      # Marque « pas de contrôle de version » (anciens appelants) ; nil vaut « aucune ligne à l'ouverture de la fiche ».
      ANY_VERSION = Object.new.freeze

      # → Entities::Analytics::UserInterview (créé ou mis à jour) | nil si expected_updated_at n'est plus la version de la ligne
      # (verrou optimiste : un autre équipier a écrit depuis la lecture ; rien n'est écrit).
      def save(interview:, expected_updated_at: ANY_VERSION)
        raise NotImplementedError, "#{self.class} doit implémenter #save"
      end
    end
  end
end
