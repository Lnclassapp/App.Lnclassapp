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

        def initialize(today: nil, hours: {}, series: [], schools: [], first: nil, rolled: nil, ids: {})
          @today = today || Port::DayCounts.new(students: 0, teachers: 0, school_admins: 0, signups: 0, exercises: 0)
          @hours = hours
          @series = series
          @schools = schools
          @first = first
          @rolled = rolled
          @ids = ids
          @calls = []
        end

        def today_counts(day:, school_id:) = (@calls << [ :today_counts, day, school_id ]) && @today

        def counts_at_hour(day:, hour:, school_id:) = (@calls << [ :counts_at_hour, day, hour, school_id ]) && @hours[day]

        def daily_actives(from:, to:, roles:, school_id:) = (@calls << [ :daily_actives, from, to, roles, school_id ]) && @series

        def first_rolled_day = @first

        def rolled_through = @rolled

        def active_schools(since:) = (@calls << [ :active_schools, since ]) && @schools

        def school_id_for(public_id:) = @ids[public_id]
      end

      def team = Entities::Identity::Actor.new(user_id: 1, role: :team, team_role: "admin")

      def teacher = Entities::Identity::Actor.new(user_id: 2, role: :teacher)

      def counts(students: 0, teachers: 0, school_admins: 0, signups: 0, exercises: 0) = Port::DayCounts.new(students:, teachers:, school_admins:, signups:, exercises:)

      def use_case(port) = BuildActivity.new(activity: port, policy: Policies::Analytics::ReadCockpitPolicy.new)

      def period(preset = "30d") = Entities::Analytics::ActivityPeriod.from_params(period: preset, from: nil, to: nil, today: TODAY)

      test "every call is refused to an actor outside the team, before any read" do
        port = FakeActivity.new
        case_ = use_case(port)

        assert_equal :forbidden, case_.frame(actor: teacher, today: TODAY, school_public_id: nil).code
        assert_equal :forbidden, case_.today(actor: teacher, now: NOW, role: "all", school_id: nil).code
        assert_equal :forbidden, case_.period(actor: teacher, period: period, today: TODAY, role: "all", school_id: nil).code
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
    end
  end
end
