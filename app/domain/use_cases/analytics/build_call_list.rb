# 🧠 DOMAINE · UseCases::Analytics::BuildCallList
# Rôle : les « 10 personnes à appeler cette semaine » du rôle choisi : candidats lus, puis tirage du lundi de la semaine en cours
# ADR  : XXXX (temps passé et suivi des entretiens) · lecture seule, appelé par Teams::Cockpit::UsersController#index
module UseCases
  module Analytics
    class BuildCallList
      Value = Data.define(:week_monday, :entries)

      # users : Ports::Analytics::UserUsageReadPort ; policy : Policies::Analytics::ReadCockpitPolicy.
      def initialize(users:, policy:)
        @users = users
        @policy = policy
      end

      # → Result(Value) | :forbidden
      def call(actor:, role:, today:)
        denied = @policy.call(actor:)
        return denied if denied.failure?

        monday = today.beginning_of_week(:monday)
        candidates = @users.call_candidates(role:, today:)
        Shared::Result.success(Value.new(week_monday: monday, entries: Entities::Analytics::CallList.draw(candidates:, week_monday: monday)))
      end
    end
  end
end
