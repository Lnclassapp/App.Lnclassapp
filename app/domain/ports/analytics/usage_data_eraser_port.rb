# 🧠 DOMAINE · Ports::Analytics::UsageDataEraserPort
# Rôle : contrat de l'effacement du journal d'usage d'un compte supprimé sur demande (journal, agrégat hebdomadaire, faits de l'élève)
# ADR  : 0151, XXXX (événements d'usage v2) §5
module Ports
  module Analytics
    module UsageDataEraserPort
      # Efface les lignes de ce compte (pas de clé étrangère : l'effacement est explicite) ; les cumuls quotidiens, sans identifiant, restent.
      # Appelé dans la transaction de l'anonymisation. → true
      def erase_for(user_id:)
        raise NotImplementedError, "#{self.class} doit implémenter #erase_for"
      end
    end
  end
end
