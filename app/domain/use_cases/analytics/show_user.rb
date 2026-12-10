# 🧠 DOMAINE · UseCases::Analytics::ShowUser
# Rôle : la fiche d'une personne : chiffres, suivi d'entretien, 30 derniers faits, depuis quand le temps est mesuré, prénoms du lecteur et du dernier modificateur
# ADR  : XXXX (temps passé et suivi des entretiens) · lecture seule, appelé par Teams::Cockpit::UsersController#show
module UseCases
  module Analytics
    class ShowUser
      EVENTS = 30
      Value = Data.define(:usage, :interview, :events, :measured_since, :editor_name, :viewer_name)

      # users : Ports::Analytics::UserUsageReadPort ; interviews : Ports::Analytics::UserInterviewPort ;
      # names : répond à #first_names(ids) → { id => prénom } ; policy : Policies::Analytics::ReadCockpitPolicy.
      def initialize(users:, interviews:, names:, policy:)
        @users = users
        @interviews = interviews
        @names = names
        @policy = policy
      end

      # → Result(Value) | :forbidden | :not_found (inconnue, anonymisée, équipe)
      def call(actor:, public_id:, today:)
        denied = @policy.call(actor:)
        return denied if denied.failure?

        usage = @users.find(public_id:, today:)
        return Shared::Result.failure(:not_found) unless usage

        interview = @interviews.find(user_id: usage.user_id)
        names = @names.first_names([ interview&.updated_by_id, actor.user_id ])
        Shared::Result.success(Value.new(usage:, interview:, events: @users.recent_events(user_id: usage.user_id, limit: EVENTS),
                                         measured_since: @users.measured_since, editor_name: names[interview&.updated_by_id], viewer_name: names[actor.user_id]))
      end
    end
  end
end
