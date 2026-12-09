# 🧠 DOMAINE · Policies::Analytics::RecordBehaviorPolicy
# Rôle : toute personne connectée (élève, enseignant, direction, équipe) écrit ses propres faits de comportement (aide, intérêt, écran vide, copie hors ligne, salle) ; le visiteur n'en écrit pas
# ADR  : ADR-XXXX-evenements-d-usage-v2 (§4.2 : écrits pour tous les rôles, élèves compris ; §4.3) · le rôle précis d'un fait est vérifié par son use case
module Policies
  module Analytics
    class RecordBehaviorPolicy
      # → Result | :forbidden
      def call(actor:)
        return Shared::Result.success if actor

        Shared::Result.failure(:forbidden)
      end
    end
  end
end
