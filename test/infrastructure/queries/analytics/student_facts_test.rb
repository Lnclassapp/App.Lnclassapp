require "test_helper"

module Queries
  module Analytics
    # Lot K : les requêtes lisent un agrégat par élève (analytics_student_facts) ; les chiffres sont ceux du journal, agrégat ou non.
    class StudentFactsTest < ActiveSupport::TestCase
      TODAY = Date.new(2026, 3, 30)
      FIRST = Date.new(2026, 3, 1)

      setup do
        @aarrr = AarrrQuery.new(today: -> { TODAY }, cache: ActiveSupport::Cache::NullStore.new)
        @cohorts = CohortQuery.new(today: -> { TODAY }, cache: ActiveSupport::Cache::NullStore.new)
        @schools = SchoolTableQuery.new(today: -> { TODAY }, cache: ActiveSupport::Cache::NullStore.new)
        @school = Orm::School.create!(drena: Orm::Drena.create!(name: "Drena K"), name: "Ecole K", school_type: "public", cycle: "both",
                                      status: "active", school_code: Entities::School::SchoolCode.generate)
        seed_students
      end

      def seed_students
        (1..12).each do |id|
          day = FIRST + (id % 4)
          log_signup(id, at: day, school_id: @school.id)
          log_event("lesson_read", at: day + 1, user_id: id, dedup_key: "read:#{id}") if id.odd?
          log_event("exercise_completed", at: day + (id % 3 == 0 ? 9 : 1), user_id: id, school_id: @school.id) if id <= 8
          log_active_day(id, on: day + 7) if id % 3 != 0
          log_active_day(id, on: day + 9) if id.even?
          log_active_day(id, on: day + 20) if id % 5 == 0
          log_event("card_activated", at: day + 12, user_id: id, school_id: @school.id, properties: { price_xof: 1500 }, dedup_key: "card:#{id}") if id == 2
        end
        log_signup(99, at: TODAY, school_id: @school.id) # inscrit le jour en cours : jamais encore agrégé
      end

      def answers
        range = { from: FIRST, to: TODAY }
        { tiles: @aarrr.tiles(**range).fetch(:tiles), funnel: @aarrr.funnel(**range), by_class: @aarrr.funnel_by_class(step: :first_lesson_read, **range),
          week: @cohorts.cohorts(grain: :week, **range), day: @cohorts.cohorts(grain: :day, **range),
          j7: @cohorts.cohorts(grain: :nth, step: 7, **range), schools: @schools.schools(**range) }
      end

      test "the rollup writes one fact row per student, and replaying it changes nothing" do
        roll_up_through(TODAY - 1)
        facts = Orm::AnalyticsStudentFact.order(:user_id).index_by(&:user_id)

        assert_equal (1..12).to_a, facts.keys
        one = facts.fetch(1)
        assert_equal [ FIRST + 1, FIRST + 2, FIRST + 2, true, false, true, nil, FIRST + 8, [ 7 ] ],
                     one.attributes.values_at("signed_up_on", "first_lesson_on", "first_exercise_on", "activated", "active_week_2", "active_day_7",
                                              "card_activated_on", "last_active_on", "active_offsets")
        two = facts.fetch(2)
        assert_equal [ nil, FIRST + 3, true, true, true, FIRST + 14, FIRST + 11, [ 7, 9 ], [ 1, 2 ] ],
                     two.attributes.values_at("first_lesson_on", "first_exercise_on", "activated", "active_week_2", "active_day_7",
                                              "card_activated_on", "last_active_on", "active_offsets", "active_weeks")
        before = Orm::AnalyticsStudentFact.order(:user_id).pluck(Arel.sql("row_to_json(analytics_student_facts)::text"))
        roll_up_through(TODAY - 1)

        assert_equal before, Orm::AnalyticsStudentFact.order(:user_id).pluck(Arel.sql("row_to_json(analytics_student_facts)::text"))
      end

      test "every figure is the same with no rollup, a full rollup or a partial one followed by later events" do
        from_journal = answers

        roll_up_through(TODAY - 1)
        assert_equal from_journal, answers

        Orm::AnalyticsDailyCount.delete_all
        Orm::AnalyticsStudentFact.delete_all
        roll_up_through(FIRST + 5)
        assert_equal from_journal, answers
      end

      test "an event arriving after the last rolled day is counted at once" do
        roll_up_through(TODAY - 1)
        before = @aarrr.funnel(from: FIRST, to: TODAY).find { it[:step] == :first_lesson_read }[:count]
        log_event("lesson_read", at: TODAY, user_id: 2, dedup_key: "read:2")

        assert_equal before + 1, @aarrr.funnel(from: FIRST, to: TODAY).find { it[:step] == :first_lesson_read }[:count]
      end

      test "replaying an old day after a later one does not move the facts back" do
        roll_up_through(TODAY - 1)
        before = answers
        RollupDailyCounts.new.call(day: FIRST + 3)

        assert_equal before, answers
      end
    end
  end
end
