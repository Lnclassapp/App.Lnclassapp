require "test_helper"

module UseCases
  module Analytics
    # Lot B du chantier cockpit-activite : assemble « Aujourd'hui » (tuiles, hier et J-7 à la même heure) et « Actifs sur la période »
    # (DAU moyen, WAU et MAU au dernier jour clos, ratio, point du jour) ; l'équipe seule.
    class BuildActivityTest < ActiveSupport::TestCase
      Port = Ports::Analytics::ActivityReadPort
      NOW = Time.utc(2026, 12, 10, 14, 20)
      TODAY = NOW.to_date

      class FakeActivity
        include Ports::Analytics::ActivityReadPort

        attr_reader :calls

        def initialize(today: nil, hours: {}, series: [], schools: [], first: nil, rolled: nil, ids: {}, cohort: nil)
          @today = today || Port::DayCounts.new(students: 0, teachers: 0, school_admins: 0, signups: 0, exercises: 0)
          @hours = hours
          @series = series
          @schools = schools
          @first = first
          @rolled = rolled
          @ids = ids
          @cohort = cohort
          @calls = []
        end

        def today_counts(day:, school_id:) = (@calls << [ :today_counts, day, school_id ]) && @today

        def counts_at_hour(day:, hour:, school_id:) = (@calls << [ :counts_at_hour, day, hour, school_id ]) && @hours[day]

        def daily_actives(from:, to:, roles:, school_id:) = (@calls << [ :daily_actives, from, to, roles, school_id ]) && @series

        def first_rolled_day = @first

        def rolled_through = @rolled

        def active_schools(since:) = (@calls << [ :active_schools, since ]) && @schools

        def school_id_for(public_id:) = @ids[public_id]

        def cohort_returns(population:, from:, to:, school_id:) = (@calls << [ :cohort_returns, population, from, to, school_id ]) && @cohort
      end

      def team = Entities::Identity::Actor.new(user_id: 1, role: :team, team_role: "admin")

      def teacher = Entities::Identity::Actor.new(user_id: 2, role: :teacher)

      def counts(students: 0, teachers: 0, school_admins: 0, signups: 0, exercises: 0) = Port::DayCounts.new(students:, teachers:, school_admins:, signups:, exercises:)

      def use_case(port) = BuildActivity.new(activity: port, policy: Policies::Analytics::ReadCockpitPolicy.new)

      def cohort(from: TODAY - 40, to: TODAY - 34) = Entities::Analytics::ActivityCohort.from_params(from: from.iso8601, to: to.iso8601, today: TODAY, rolled_through: TODAY - 1)

      def returns(size, **by_step) = Port::CohortReturns.new(size:, returns: (1..30).index_with { by_step.fetch(:"n#{it}", 0) })

      def period(preset = "30d") = Entities::Analytics::ActivityPeriod.from_params(period: preset, from: nil, to: nil, today: TODAY)

      test "every call is refused to an actor outside the team, before any read" do
        port = FakeActivity.new
        case_ = use_case(port)

        assert_equal :forbidden, case_.frame(actor: teacher, today: TODAY, school_public_id: nil).code
        assert_equal :forbidden, case_.today(actor: teacher, now: NOW, role: "all", school_id: nil).code
        assert_equal :forbidden, case_.period(actor: teacher, period: period, today: TODAY, role: "all", school_id: nil).code
        assert_equal :forbidden, case_.retention(actor: teacher, population: "students", cohort: cohort, school_id: nil, rolled_through: TODAY - 1).code
        assert_empty port.calls
      end

      test "frame gives the first and last aggregated days, the schools active over 90 days and the resolved school" do
        schools = [ Port::SchoolOption.new(public_id: "ecole-a", name: "A") ]
        port = FakeActivity.new(first: TODAY - 40, rolled: TODAY - 1, schools:, ids: { "ecole-a" => 7 })

        frame = use_case(port).frame(actor: team, today: TODAY, school_public_id: "ecole-a").value

        assert_equal [ TODAY - 40, TODAY - 1, schools, 7 ], [ frame.first_day, frame.rolled_through, frame.schools, frame.school_id ]
        assert_includes port.calls, [ :active_schools, TODAY - 89 ]
        assert_nil use_case(port).frame(actor: team, today: TODAY, school_public_id: "inconnu").value.school_id
        assert_nil use_case(port).frame(actor: team, today: TODAY, school_public_id: nil).value.school_id
      end

      test "today builds the five tiles with yesterday and last week at the current hour" do
        port = FakeActivity.new(today: counts(students: 3, teachers: 1, school_admins: 1, signups: 3, exercises: 4),
                                hours: { TODAY - 1 => counts(students: 5, teachers: 1, signups: 1, exercises: 2),
                                         TODAY - 7 => counts(students: 2) })

        today = use_case(port).today(actor: team, now: NOW, role: "all", school_id: nil).value

        assert_equal 14, today.hour
        assert_equal %i[students teachers school_admins signups exercises], today.tiles.map(&:key)
        assert_equal [ 3, 5, 2 ], today.tiles.first.then { [ it.value, it.yesterday, it.last_week ] }
        assert_equal [ 4, 2, 0 ], today.tiles.last.then { [ it.value, it.yesterday, it.last_week ] }
        assert_includes port.calls, [ :counts_at_hour, TODAY - 1, 14, nil ]
        assert_includes port.calls, [ :counts_at_hour, TODAY - 7, 14, nil ]
      end

      test "a comparison day that is not aggregated is nil, never zero" do
        port = FakeActivity.new(hours: { TODAY - 7 => counts(students: 2) })

        tile = use_case(port).today(actor: team, now: NOW, role: "all", school_id: nil).value.tiles.first

        assert_nil tile.yesterday
        assert_equal 2, tile.last_week
      end

      test "the role filter keeps the tile of the role, signups for students and teachers, exercises for students" do
        keys = ->(role) { use_case(FakeActivity.new).today(actor: team, now: NOW, role:, school_id: 7).value.tiles.map(&:key) }

        assert_equal %i[students signups exercises], keys.("student")
        assert_equal %i[teachers signups], keys.("teacher")
        assert_equal %i[school_admins], keys.("school_admin")
        assert_equal %i[students teachers school_admins signups exercises], keys.("inconnu")
      end

      test "period averages the closed days' DAU and reads WAU and MAU at the last closed day" do
        series = [ Port::DayActives.new(day: TODAY - 3, dau: 10, wau: 20, mau: 100), Port::DayActives.new(day: TODAY - 2, dau: 20, wau: 30, mau: 100),
                   Port::DayActives.new(day: TODAY - 1, dau: 15, wau: 40, mau: 120) ]
        port = FakeActivity.new(series:, today: counts(students: 6))

        result = use_case(port).period(actor: team, period: period, today: TODAY, role: "student", school_id: nil).value

        assert_equal series, result.series
        assert_equal 15.0, result.dau_average
        assert_equal [ 40, 120, TODAY - 1 ], [ result.wau, result.mau, result.last_day ]
        assert_in_delta 12.5, result.ratio, 0.01
        assert_equal 6, result.live_dau
        assert_includes port.calls, [ :daily_actives, TODAY - 29, TODAY, %w[student], nil ]
      end

      test "the day in progress is kept out of the averages, and out of the curve when the period ends before today" do
        series = [ Port::DayActives.new(day: TODAY - 1, dau: 8, wau: 8, mau: 8) ]
        past = Entities::Analytics::ActivityPeriod.from_params(period: "custom", from: (TODAY - 9).iso8601, to: (TODAY - 1).iso8601, today: TODAY)

        result = use_case(FakeActivity.new(series:)).period(actor: team, period: past, today: TODAY, role: "all", school_id: 3).value

        assert_nil result.live_dau
        assert_equal 8.0, result.dau_average
      end

      test "a period without any aggregated day is empty, with no ratio when MAU is zero" do
        empty = use_case(FakeActivity.new).period(actor: team, period: period("7d"), today: TODAY, role: "all", school_id: nil).value
        zero = use_case(FakeActivity.new(series: [ Port::DayActives.new(day: TODAY - 1, dau: 0, wau: 0, mau: 0) ]))
               .period(actor: team, period: period, today: TODAY, role: "all", school_id: nil).value

        assert_empty empty.series
        assert_nil empty.dau_average
        assert_nil empty.ratio
        assert_nil zero.ratio
        assert_equal 0.0, zero.dau_average
      end

      test "an aggregated day equal to today is ignored in the series" do
        series = [ Port::DayActives.new(day: TODAY, dau: 1, wau: 1, mau: 1), Port::DayActives.new(day: TODAY - 1, dau: 4, wau: 5, mau: 6) ]

        result = use_case(FakeActivity.new(series:)).period(actor: team, period: period, today: TODAY, role: "all", school_id: nil).value

        assert_equal [ TODAY - 1 ], result.series.map(&:day)
      end

      test "a one-day period of today shows the live DAU, with WAU and MAU of the last closed day and the ratio" do
        series = [ Port::DayActives.new(day: TODAY - 1, dau: 15, wau: 40, mau: 120) ]
        port = FakeActivity.new(series:, today: counts(students: 6))

        result = use_case(port).period(actor: team, period: period("today"), today: TODAY, role: "student", school_id: nil).value

        assert_equal [ 6.0, 6, 40, 120, TODAY - 1 ], [ result.dau_average, result.live_dau, result.wau, result.mau, result.last_day ]
        assert_in_delta 5.0, result.ratio, 0.01
        assert_empty result.series
        assert_includes port.calls, [ :daily_actives, TODAY - 1, TODAY - 1, %w[student], nil ]
      end

      test "a one-day period of today without any closed day keeps the live DAU and has no WAU, MAU or ratio" do
        result = use_case(FakeActivity.new(today: counts(students: 6))).period(actor: team, period: period("today"), today: TODAY, role: "student", school_id: nil).value

        assert_equal 6.0, result.dau_average
        assert_nil result.wau
        assert_nil result.ratio
      end

      test "retention gives the size and the rate of each reached day, nil for a day the cohort has not reached" do
        port = FakeActivity.new(cohort: returns(4, n1: 2, n7: 1, n30: 4))
        cohort = cohort(from: TODAY - 36, to: TODAY - 34) # J30 : to + 30 = TODAY - 4

        result = use_case(port).retention(actor: team, population: "students", cohort:, school_id: 3, rolled_through: TODAY - 1).value

        assert_equal [ :students, cohort, 4 ], [ result.population, result.cohort, result.size ]
        assert_equal [ 50.0, 0.0, 25.0, 100.0 ], [ 1, 2, 7, 30 ].map { result.rates.fetch(it) }
        assert_includes port.calls, [ :cohort_returns, :students, cohort.from, cohort.to, 3 ]
      end

      test "retention leaves the days beyond the last aggregated day nil, never zero" do
        port = FakeActivity.new(cohort: returns(4, n1: 2))
        young = cohort(from: TODAY - 12, to: TODAY - 10) # atteint jusqu'à J9

        rates = use_case(port).retention(actor: team, population: "teachers", cohort: young, school_id: nil, rolled_through: TODAY - 1).value.rates

        assert_equal 50.0, rates.fetch(1)
        assert_nil rates.fetch(14)
        assert_nil rates.fetch(30)
        assert_equal [ :cohort_returns, :teachers ], port.calls.last.first(2)
      end

      test "retention of an empty cohort has no rate and an unknown population is the students" do
        port = FakeActivity.new(cohort: returns(0))

        result = use_case(port).retention(actor: team, population: "nimporte", cohort:, school_id: nil, rolled_through: TODAY - 1).value

        assert_equal [ :students, 0 ], [ result.population, result.size ]
        assert(result.rates.values.all?(&:nil?))
      end

      test "retention without any aggregated day has no rate" do
        result = use_case(FakeActivity.new(cohort: returns(3, n1: 1))).retention(actor: team, population: "students", cohort:, school_id: nil, rolled_through: nil).value

        assert(result.rates.values.all?(&:nil?))
      end
    end
  end
end
