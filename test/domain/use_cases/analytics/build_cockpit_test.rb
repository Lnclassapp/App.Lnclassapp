require "test_helper"

module UseCases
  module Analytics
    # PRD « North Star », « Objectif », « Semaine scolaire et vacances » : la semaine du Cockpit assemblée depuis les ports de lecture.
    class BuildCockpitTest < ActiveSupport::TestCase
      Period = Data.define(:starts_on, :ends_on)

      MONDAY = Date.new(2026, 11, 30)

      class FakeActives
        include Ports::Analytics::WeeklyActivesReadPort

        def initialize(students:, teachers: {})
          @students = students
          @teachers = teachers
          @calls = []
        end

        attr_reader :calls

        def series(role:, weeks:)
          @calls << role
          source = role == :student ? @students : @teachers
          weeks.to_h { |week| [ week.monday, source.fetch(week.monday, 0) ] }
        end
      end

      class FakeCockpit
        include Ports::Analytics::CockpitReadPort

        def initialize(activation: {}, retention: {}, classes: {}, inflow: { sources: [], cards_activated: 0 })
          @activation = activation
          @retention = retention
          @classes = classes
          @inflow = inflow
        end

        def activation(weeks:) = weeks.to_h { |week| [ week.monday, @activation.fetch(week.monday, { signups: 0, activated: 0 }) ] }

        def retention(weeks:) = weeks.to_h { |week| [ week.monday, @retention.fetch(week.monday, { cohort: 0, retained: 0 }) ] }

        def active_classes(weeks:) = weeks.to_h { |week| [ week.monday, @classes.fetch(week.monday, 0) ] }

        def inflow(week:) = @inflow
      end

      def week = Entities::Analytics::SchoolWeek.new(monday: MONDAY)
      def weeks = Entities::Analytics::SchoolWeek.recent(12, today: MONDAY + 7)
      def calendar(*periods) = Entities::Analytics::HolidayCalendar.new(periods)

      def team = Entities::Identity::Actor.new(user_id: 1, role: :team, team_role: "admin")

      def use_case(students: {}, teachers: {}, **cockpit)
        BuildCockpit.new(weekly_actives: FakeActives.new(students:, teachers:), cockpit: FakeCockpit.new(**cockpit),
                         policy: Policies::Analytics::ReadCockpitPolicy.new)
      end

      def build(students:, teachers: {}, calendar: calendar(), **cockpit)
        use_case(students:, teachers:, **cockpit).call(actor: team, week:, weeks:, calendar:).value
      end

      test "an actor who is not on the team gets nothing and no port is read" do
        teacher = Entities::Identity::Actor.new(user_id: 2, role: :teacher)
        result = use_case.call(actor: teacher, week:, weeks:, calendar: calendar())

        assert_equal :forbidden, result.code
        assert_nil result.value
      end

      test "the North Star is the number of learners of the week and the change against the last week" do
        summary = build(students: { MONDAY => 132, MONDAY - 7 => 120 })

        assert_equal 132, summary.learners
        assert_equal 120, summary.previous_learners
      end

      test "a week without any exercise has no North Star and no change" do
        summary = build(students: { MONDAY - 7 => 120 })

        assert_nil summary.learners
        assert_equal 120, summary.previous_learners
      end

      test "the series covers the twelve weeks and the goal reads the last week outside holidays" do
        students = (1..4).to_h { |index| [ MONDAY - (7 * index), 120 ] }
        summary = build(students: students.merge(MONDAY => 100))

        assert_equal 12, summary.series.size
        assert_equal 126, summary.goal.target
        assert_equal 26, summary.goal.missing(100)
      end

      test "the previous week skips holidays for the change and the levers" do
        holidays = calendar(Period.new(MONDAY - 7, MONDAY - 1))
        summary = build(students: { MONDAY => 110, MONDAY - 7 => 5, MONDAY - 14 => 100 }, calendar: holidays,
                        activation: { MONDAY => { signups: 10, activated: 4 }, MONDAY - 14 => { signups: 10, activated: 2 } })

        assert_equal 100, summary.previous_learners
        assert_equal({ value: 4, previous: 2, share: 40.0 }, summary.levers[:activated])
      end

      test "the levers read activation, retention, teachers and classes with their previous values" do
        summary = build(students: { MONDAY => 10, MONDAY - 7 => 10 }, teachers: { MONDAY => 164, MONDAY - 7 => 158 },
                        activation: { MONDAY => { signups: 100, activated: 41 } },
                        retention: { MONDAY => { cohort: 100, retained: 58 }, MONDAY - 7 => { cohort: 100, retained: 61 } },
                        classes: { MONDAY => 121, MONDAY - 7 => 121 })

        assert_equal({ value: 41, previous: 0, share: 41.0 }, summary.levers[:activated])
        assert_equal({ value: 58.0, previous: 61.0 }, summary.levers[:retention])
        assert_equal({ value: 164, previous: 158 }, summary.levers[:teachers])
        assert_equal({ value: 121, previous: 121 }, summary.levers[:classes])
      end

      test "a cohort without student has no retention rather than 0 %" do
        summary = build(students: { MONDAY => 10 })

        assert_nil summary.levers[:retention][:value]
        assert_nil summary.levers[:activated][:share]
      end

      test "without a previous week the levers have no previous value" do
        summary = build(students: { MONDAY => 10 }, calendar: calendar(*weeks.first(11).map { Period.new(it.monday, it.sunday) }))

        assert_nil summary.levers[:teachers][:previous]
        assert_nil summary.levers[:classes][:previous]
        assert_nil summary.levers[:activated][:previous]
      end

      test "what moved lists the levers beyond 10 percent, the biggest first" do
        summary = build(students: { MONDAY => 10, MONDAY - 7 => 10 }, teachers: { MONDAY => 150, MONDAY - 7 => 100 },
                        retention: { MONDAY => { cohort: 100, retained: 50 }, MONDAY - 7 => { cohort: 100, retained: 100 } },
                        classes: { MONDAY => 100, MONDAY - 7 => 100 })

        assert_equal %i[retention teachers], summary.movements.pluck(:key)
      end

      test "the acquisition and the revenue come from the inflow" do
        inflow = { sources: [ { source: "whatsapp", count: 7 } ], cards_activated: 3 }
        summary = build(students: { MONDAY => 10 }, inflow:)

        assert_equal inflow[:sources], summary.sources
        assert_equal 3, summary.cards_activated
      end
    end
  end
end
