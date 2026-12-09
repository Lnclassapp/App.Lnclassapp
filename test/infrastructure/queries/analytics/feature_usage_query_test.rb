require "test_helper"

module Queries
  module Analytics
    # PRD « Usage des fonctionnalités » et « Portes » : adoption = comptes actifs du segment qui ont fait un usage, rétention S+4 = utilisateurs de
    # la semaine S-4 qui reviennent à la semaine S, portes = comptes ayant cliqué ; jours d'Abidjan, bornes incluses.
    class FeatureUsageQueryTest < ActiveSupport::TestCase
      WEEK = Entities::Analytics::SchoolWeek.new(monday: Date.new(2026, 11, 30))
      TO = WEEK.sunday
      FROM = TO - 29

      setup { @query = FeatureUsageQuery.new }

      def active(user_id, monday = WEEK.monday, role: "student") = Orm::AnalyticsWeeklyActive.create!(week_start: monday, user_id:, role:)

      def use(user_id, name, on, role: "student") = log_event(name, at: on, user_id:, role:)

      def adoption(segment = :students) = @query.adoption(segment:, from: FROM, to: TO)

      test "every feature is answered, with no data when nobody is active" do
        result = adoption

        assert_equal Entities::Analytics::Feature::ALL, result.keys
        assert_equal({ users: 0, base: 0, active_days: nil }, result[:assignments])
      end

      test "adoption counts the active students who used the feature, the base is every active student" do
        (1..4).each { active(it) }
        use(1, "exercise_completed", WEEK.monday)
        use(2, "exercise_started", WEEK.monday + 1)

        result = adoption

        assert_equal 2, result[:practice][:users]
        assert_equal 4, result[:practice][:base]
        assert_equal 4, result[:assignments][:base]
        assert_equal 0, result[:assignments][:users]
      end

      test "a student who used two events of one feature, on several days, counts once and the days are distinct days" do
        active(1)
        active(2)
        use(1, "exercise_started", WEEK.monday)
        use(1, "exercise_completed", WEEK.monday)
        use(1, "exercise_completed", WEEK.monday + 2)
        use(2, "correction_opened", WEEK.monday + 3)

        practice = adoption[:practice]

        assert_equal 2, practice[:users]
        assert_equal 1.5, practice[:active_days]
      end

      test "days per user are scaled to 30 days when the window is shorter" do
        active(1)
        use(1, "exercise_started", WEEK.monday)
        use(1, "exercise_started", WEEK.monday + 1)

        result = @query.adoption(segment: :students, from: TO - 14, to: TO)

        assert_equal 4.0, result[:practice][:active_days]
      end

      test "the window bounds are inclusive: the first and last day count, the day before and the day after do not" do
        (1..4).each { active(it) }
        use(1, "exercise_started", FROM)
        use(2, "exercise_started", TO)
        use(3, "exercise_started", FROM - 1)
        use(4, "exercise_started", TO + 1)

        assert_equal 2, adoption[:practice][:users]
      end

      test "an account active outside the window weeks is not in the base and does not count as a user" do
        active(1, WEEK.monday - 35)
        active(2)
        use(1, "exercise_started", WEEK.monday)
        use(2, "exercise_started", WEEK.monday)

        practice = adoption[:practice]

        assert_equal 1, practice[:users]
        assert_equal 1, practice[:base]
      end

      test "the base spans the weeks that overlap the window, the week of the first day included" do
        active(1, Date.new(2026, 11, 2))
        use(1, "exercise_started", FROM)

        assert_equal({ users: 1, base: 1, active_days: 1.0 }, adoption[:practice])
      end

      test "events of the other role and events that are no usage are ignored" do
        active(1)
        active(10, role: "teacher")
        use(10, "assignment_created", WEEK.monday, role: "teacher")
        use(1, "study_room_reported", WEEK.monday)
        use(1, "push_sent", WEEK.monday)

        result = adoption

        assert_equal 0, result[:assignments][:users]
        assert_equal 0, result[:study_rooms][:users]
        assert_equal 0, result[:notifications][:users]
        assert_equal 1, result[:practice][:base]
      end

      test "the teacher segment reads the teachers" do
        active(1)
        active(10, role: "teacher")
        active(11, role: "teacher")
        use(10, "assignment_created", WEEK.monday, role: "teacher")
        use(1, "exercise_started", WEEK.monday)

        result = adoption(:teachers)

        assert_equal({ users: 1, base: 2, active_days: 1.0 }, result[:assignments])
        assert_equal 0, result[:practice][:users]
      end

      test "an unknown segment is refused" do
        assert_raises(ArgumentError) { adoption(:parents) }
      end

      test "S+4 retention: 2 of the 4 users of week S-4 use the feature again in week S" do
        (1..4).each { use(it, "revision_sheet_opened", WEEK.monday - 28) }
        use(1, "revision_sheet_opened", WEEK.monday)
        use(2, "notion_practice_started", TO)
        use(5, "revision_sheet_opened", WEEK.monday)

        assert_equal 50.0, @query.retention_s4(segment: :students, week: WEEK)[:revision_sheets]
      end

      test "S+4 retention is empty when nobody used the feature four weeks before, never 0" do
        use(1, "exercise_started", WEEK.monday)
        use(2, "exercise_started", WEEK.monday - 21)

        result = @query.retention_s4(segment: :students, week: WEEK)

        assert_equal Entities::Analytics::Feature::ALL, result.keys
        assert_nil result[:practice]
        assert_nil result[:assignments]
      end

      test "S+4 retention reads the whole week S-4, Monday to Sunday, and nothing of the weeks around it" do
        use(1, "exercise_started", WEEK.monday - 28)
        use(2, "exercise_started", WEEK.monday - 22)
        use(3, "exercise_started", WEEK.monday - 29)
        use(4, "exercise_started", WEEK.monday - 21)
        [ 1, 2 ].each { use(it, "exercise_started", WEEK.monday) }

        assert_equal 100.0, @query.retention_s4(segment: :students, week: WEEK)[:practice]
      end

      test "S+4 retention counts a user who comes back again before the week S as not retained" do
        use(1, "exercise_started", WEEK.monday - 28)
        use(1, "exercise_started", WEEK.monday - 14)

        assert_equal 0.0, @query.retention_s4(segment: :students, week: WEEK)[:practice]
      end

      test "S+4 retention of the teachers counts teachers only" do
        use(10, "assignment_created", WEEK.monday - 28, role: "teacher")
        use(10, "assignment_created", WEEK.monday, role: "teacher")
        use(1, "assignment_created", WEEK.monday - 28)

        assert_equal 100.0, @query.retention_s4(segment: :teachers, week: WEEK)[:assignments]
        assert_nil @query.retention_s4(segment: :teachers, week: WEEK)[:practice]
      end

      test "an unknown segment is refused for retention" do
        assert_raises(ArgumentError) { @query.retention_s4(segment: :parents, week: WEEK) }
      end

      def click(door, user_id: nil, role: "student", on: WEEK.monday, visitor_id: nil)
        Orm::AnalyticsEvent.insert_all!([ { name: "feature_interest", user_id:, visitor_id:, role:, occurred_at: on.to_time(:utc) + 12.hours, occurred_on: on,
                                            properties: { feature: door } } ])
      end

      test "doors without any click read 0, every door of the closed list is answered" do
        assert_equal({ "subscribe" => 0, "littera" => 0, "composa" => 0, "homework_ci" => 0 }, @query.interest(from: FROM, to: TO))
      end

      test "a door counts accounts, students included: the same account clicking twice counts once" do
        click("subscribe", user_id: 1)
        click("subscribe", user_id: 1, on: WEEK.monday + 1)
        click("subscribe", user_id: 2, role: "teacher")
        click("littera", user_id: 3)

        result = @query.interest(from: FROM, to: TO)

        assert_equal [ 2, 1, 0, 0 ], result.values
      end

      test "a click without account counts by visitor, and the bounds of the window are inclusive" do
        click("composa", visitor_id: SecureRandom.uuid)
        click("composa", user_id: 1, on: FROM)
        click("composa", user_id: 2, on: TO)
        click("composa", user_id: 3, on: FROM - 1)
        click("composa", user_id: 4, on: TO + 1)

        assert_equal 3, @query.interest(from: FROM, to: TO)["composa"]
      end

      test "a door outside the closed list is ignored" do
        click("Jean 0700000000", user_id: 1)

        assert_equal [ 0, 0, 0, 0 ], @query.interest(from: FROM, to: TO).values
      end
    end
  end
end
