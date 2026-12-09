# 🧠 DOMAINE · UseCases::Analytics::BuildCockpit
# Rôle : assemble la semaine du Cockpit (North Star, objectif, leviers, ce qui a bougé, acquisition, revenu) depuis les ports de lecture
# ADR  : 0028, XXXX (événements d'usage v2) §4.3.5 · lecture seule, appelé par Teams::DashboardsController#show
module UseCases
  module Analytics
    class BuildCockpit
      D = Entities::Analytics::Definitions

      # weekly_actives : Ports::Analytics::WeeklyActivesReadPort ; cockpit : Ports::Analytics::CockpitReadPort ; policy : Policies::Analytics::ReadCockpitPolicy.
      def initialize(weekly_actives:, cockpit:, policy:)
        @weekly_actives = weekly_actives
        @cockpit = cockpit
        @policy = policy
      end

      # week : SchoolWeek choisie ; weeks : les 12 dernières semaines closes ; calendar : HolidayCalendar. → Result(Entities::Analytics::CockpitSummary) | :forbidden
      def call(actor:, week:, weeks:, calendar:)
        denied = @policy.call(actor:)
        return denied if denied.failure?

        series = @weekly_actives.series(role: :student, weeks:)
        goal = Entities::Analytics::WeeklyGoal.new(series:, week:, calendar:)
        previous = goal.previous_week
        compared = [ previous, week ].compact
        levers = read_levers(compared, week:, previous:)
        inflow = @cockpit.inflow(week:)
        summary = Entities::Analytics::CockpitSummary.new(
          week:, learners: series[week.monday].to_i.positive? ? series[week.monday] : nil, previous_learners: goal.previous_value, series:,
          goal:, growth: goal.average_growth, levers:, movements: Entities::Analytics::LeverMovement.top(movable(levers)),
          sources: inflow[:sources], cards_activated: inflow[:cards_activated]
        )
        Shared::Result.success(summary)
      end

      private

      def read_levers(compared, week:, previous:)
        activation = @cockpit.activation(weeks: compared)
        retention = @cockpit.retention(weeks: compared)
        teachers = @weekly_actives.series(role: :teacher, weeks: compared)
        classes = @cockpit.active_classes(weeks: compared)
        {
          activated: { value: activation[week.monday][:activated], previous: previous && activation[previous.monday][:activated],
                       share: D.rate(activation[week.monday][:activated], activation[week.monday][:signups]) },
          retention: { value: rate(retention, week), previous: previous && rate(retention, previous) },
          teachers: { value: teachers[week.monday], previous: previous && teachers[previous.monday] },
          classes: { value: classes[week.monday], previous: previous && classes[previous.monday] }
        }
      end

      def rate(table, week) = D.rate(table[week.monday][:retained], table[week.monday][:cohort])

      # La rétention est un taux : « Ce qui a bougé » la dit en points.
      def movable(levers)
        levers.map { |key, lever| { key:, current: lever[:value], previous: lever[:previous], unit: key == :retention ? :points : :percent } }
      end
    end
  end
end
