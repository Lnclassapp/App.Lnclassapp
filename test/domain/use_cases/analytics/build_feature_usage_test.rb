require "test_helper"

module UseCases
  module Analytics
    # PRD « Usage des fonctionnalités » et « Portes » : adoption, rétention S+4 et verdict de chaque fonctionnalité sur 30 jours finissant
    # à la semaine choisie ; verdict calculé par la règle du domaine, « — » (nil) sans mesure ; une porte sans clic vaut 0.
    class BuildFeatureUsageTest < ActiveSupport::TestCase
      WEEK = Entities::Analytics::SchoolWeek.new(monday: Date.new(2026, 11, 30))
      FEATURES = Entities::Analytics::Feature::ALL

      class FakeUsage
        include Ports::Analytics::FeatureUsageReadPort

        attr_reader :calls

        def initialize(adoption: {}, retention: {}, interest: {})
          @adoption = adoption
          @retention = retention
          @interest = interest
          @calls = []
        end

        def adoption(segment:, from:, to:)
          @calls << [ :adoption, segment, from, to ]
          FEATURES.index_with { @adoption.fetch(it, { users: 0, base: 0, active_days: nil }) }
        end

        def retention_s4(segment:, week:)
          @calls << [ :retention_s4, segment, week ]
          FEATURES.index_with { @retention[it] }
        end

        def interest(from:, to:)
          @calls << [ :interest, from, to ]
          Entities::Analytics::Door::ALL.index_with { @interest.fetch(it, 0) }
        end
      end

      def team = Entities::Identity::Actor.new(user_id: 1, role: :team, team_role: "admin")

      def build(usage, actor: team, segment: :students)
        UseCases::Analytics::BuildFeatureUsage.new(usage:, policy: Policies::Analytics::ReadCockpitPolicy.new).call(actor:, segment:, week: WEEK)
      end

      test "it reads the 30 days that end on the Sunday of the chosen week, for the chosen segment" do
        usage = FakeUsage.new

        build(usage, segment: :teachers)

        assert_equal [ :adoption, :teachers, Date.new(2026, 11, 7), Date.new(2026, 12, 6) ], usage.calls[0]
        assert_equal [ :retention_s4, :teachers, WEEK ], usage.calls[1]
        assert_equal [ :interest, Date.new(2026, 11, 7), Date.new(2026, 12, 6) ], usage.calls[2]
      end

      test "a feature used by 86 of 100 actives, 44 percent back at S+4, is Core with its adoption and days per month" do
        usage = FakeUsage.new(adoption: { assignments: { users: 86, base: 100, active_days: 5.1 } }, retention: { assignments: 44.0 })

        row = build(usage).value.rows.first

        assert_equal :assignments, row.feature
        assert_equal [ 86, 100, 86.0, 5.1, 44.0, :core ], [ row.users, row.base, row.adoption, row.active_days, row.retention, row.verdict ]
      end

      test "the rows follow the closed list of features" do
        assert_equal FEATURES, build(FakeUsage.new).value.rows.map(&:feature)
      end

      test "a feature nobody used among 100 actives is 0 percent and too early, not a dash" do
        usage = FakeUsage.new(adoption: { practice: { users: 0, base: 100, active_days: nil } })

        row = build(usage).value.rows.find { it.feature == :practice }

        assert_equal 0.0, row.adoption
        assert_nil row.active_days
        assert_nil row.retention
        assert_equal :too_early, row.verdict
      end

      test "a segment without any active account has no adoption and no verdict" do
        row = build(FakeUsage.new).value.rows.first

        assert_nil row.adoption
        assert_nil row.verdict
      end

      test "a feature that holds but is little used is Push, one that does not hold is Improve" do
        usage = FakeUsage.new(adoption: { practice: { users: 23, base: 100, active_days: 3.4 }, revision_sheets: { users: 31, base: 100, active_days: 2.2 } },
                              retention: { practice: 61.0, revision_sheets: 29.9 })

        verdicts = build(usage).value.rows.to_h { [ it.feature, it.verdict ] }

        assert_equal :push, verdicts[:practice]
        assert_equal :improve, verdicts[:revision_sheets]
      end

      test "every door is listed with its count, a door without click reads 0" do
        usage = FakeUsage.new(interest: { "subscribe" => 7 })

        doors = build(usage).value.doors

        assert_equal Entities::Analytics::Door::ALL, doors.map(&:door)
        assert_equal [ 7, 0, 0, 0 ], doors.map(&:count)
      end

      test "the report carries the segment, the period read and the base shared by every row" do
        usage = FakeUsage.new(adoption: FEATURES.index_with { { users: 1, base: 40, active_days: 1.0 } })

        report = build(usage, segment: :teachers).value

        assert_equal :teachers, report.segment
        assert_equal [ Date.new(2026, 11, 7), Date.new(2026, 12, 6) ], [ report.from, report.to ]
        assert_equal 40, report.base
      end

      test "anyone outside the team is refused and nothing is read" do
        usage = FakeUsage.new

        [ :teacher, :school_admin, :student, nil ].map { it && Entities::Identity::Actor.new(user_id: 2, role: it) }.each do |actor|
          result = build(usage, actor:)

          assert_predicate result, :failure?
          assert_equal :forbidden, result.code
        end
        assert_empty usage.calls
      end
    end
  end
end
