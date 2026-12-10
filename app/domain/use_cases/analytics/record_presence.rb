# 🧠 DOMAINE · UseCases::Analytics::RecordPresence
# Rôle : un battement du navigateur ajoute 60 s au temps passé du jour (heure d'Abidjan = UTC) de l'élève, de l'enseignant ou de la direction ; l'équipe n'est pas mesurée
# ADR  : XXXX (temps passé et suivi des entretiens) §4
module UseCases
  module Analytics
    class RecordPresence
      # presences : Ports::Analytics::PresencePort ; policy : Policies::Analytics::RecordPresencePolicy ; clock : répond à #now.
      def initialize(presences:, policy:, clock:)
        @presences = presences
        @policy = policy
        @clock = clock
      end

      # → Result(true : 60 s ajoutées | false : écart ou plafond, rien d'ajouté) | :forbidden (visiteur, équipe)
      def call(actor:)
        allowed = @policy.call(actor:)
        return allowed if allowed.failure?

        now = @clock.now.utc
        Shared::Result.success(@presences.add_beat(user_id: actor.user_id, day: now.to_date, at: now))
      end
    end
  end
end
