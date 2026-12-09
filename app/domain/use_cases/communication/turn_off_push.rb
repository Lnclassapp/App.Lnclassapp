# 🧠 DOMAINE · UseCases::Communication::TurnOffPush
# Rôle : l'élève coupe les notifications : l'interrupteur est posé pour tous ses navigateurs, l'abonnement de la session courante est supprimé
# ADR  : 0146 (§4.2), ADR-XXXX-evenements-d-usage-v2 (§4.2 : push_opted_out)
module UseCases
  module Communication
    class TurnOffPush
      # event_log : Ports::Analytics::EventLogPort ; la coupure vaut pour tous les motifs : l'événement ne porte aucun motif.
      def initialize(users:, preferences:, subscriptions:, policy:, clock:, event_log:)
        @users = users
        @preferences = preferences
        @subscriptions = subscriptions
        @policy = policy
        @clock = clock
        @event_log = event_log
      end

      # → success | :forbidden
      def call(actor:, session_id:)
        allowed = @policy.call(actor:, user: @users.find(id: actor&.user_id))
        return allowed if allowed.failure?

        now = @clock.now
        @preferences.turn_off(user_id: actor.user_id, at: now)
        @subscriptions.delete_for_sessions(session_ids: [ session_id ])
        record(actor, now)
        Shared::Result.success
      end

      private

      # Une fois par élève et par jour. Le résultat du journal n'est pas une erreur : la coupure est faite quand même.
      def record(actor, now)
        @event_log.record(event: Entities::Analytics::Event.new(
          name: "push_opted_out", user_id: actor.user_id, role: actor.role.to_s, school_id: actor.school_id, occurred_at: now,
          dedup_key: "optout:#{actor.user_id}:#{now.utc.to_date.iso8601}"
        ))
      end
    end
  end
end
