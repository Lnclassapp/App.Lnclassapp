require "test_helper"

module Repositories
  module Analytics
    # Lecture des agrégats (élèves, hebdomadaire, quotidien) : jamais le journal brut.
    class CockpitReadRepositoryTest < ActiveSupport::TestCase
      MONDAY = Date.new(2026, 11, 30)

      setup do
        @repository = CockpitReadRepository.new
        @week = Entities::Analytics::SchoolWeek.new(monday: MONDAY)
      end

      def fact(user_id, signed_up_on, activated: false)
        Orm::AnalyticsStudentFact.create!(user_id:, signed_up_on:, signed_up_at: signed_up_on.to_time(:utc), activated:)
      end

      def active(user_id, monday, classroom_id: nil, role: "student")
        Orm::AnalyticsWeeklyActive.create!(week_start: monday, user_id:, role:, classroom_id:)
      end

      test "activation counts the signups of each week and those activated" do
        fact(1, MONDAY, activated: true)
        fact(2, MONDAY + 6)
        fact(3, MONDAY - 1, activated: true)
        fact(4, MONDAY + 7, activated: true)

        result = @repository.activation(weeks: [ @week.previous, @week ])

        assert_equal({ @week.previous.monday => { signups: 1, activated: 1 }, MONDAY => { signups: 2, activated: 1 } }, result)
      end

      test "activation gives zeros for a week without signup" do
        assert_equal({ MONDAY => { signups: 0, activated: 0 } }, @repository.activation(weeks: [ @week ]))
      end

      test "retention reads the cohort of the previous week and those active in the week, once each" do
        fact(1, MONDAY - 3)
        fact(2, MONDAY - 3)
        fact(3, MONDAY - 3)
        fact(4, MONDAY)
        active(1, MONDAY, classroom_id: 1)
        active(1, MONDAY, classroom_id: 2)
        active(2, MONDAY - 7)
        active(4, MONDAY, role: "teacher")

        assert_equal({ MONDAY => { cohort: 3, retained: 1 } }, @repository.retention(weeks: [ @week ]))
      end

      test "active classes are those with five learners at least, a learner counted once per class" do
        6.times { |index| active(index + 1, MONDAY, classroom_id: 10) }
        4.times { |index| active(index + 20, MONDAY, classroom_id: 11) }
        5.times { |index| active(index + 30, MONDAY - 7, classroom_id: 12) }
        active(99, MONDAY)

        assert_equal({ MONDAY => 1, MONDAY - 7 => 1 }, @repository.active_classes(weeks: [ @week, @week.previous ]))
        assert_equal({ MONDAY + 7 => 0 }, @repository.active_classes(weeks: [ @week.shift(1) ]))
      end

      test "inflow lists the signups of the week by source and the cards activated" do
        count = ->(name, day, source, events) { Orm::AnalyticsDailyCount.create!(day:, name:, source:, role: "student", events:) }
        count.("signup_completed", MONDAY, "whatsapp", 4)
        count.("signup_completed", MONDAY + 3, "whatsapp", 3)
        count.("signup_completed", MONDAY + 3, nil, 2)
        count.("signup_completed", MONDAY + 7, "ecole", 9)
        count.("card_activated", MONDAY + 1, nil, 5)
        count.("exercise_completed", MONDAY + 1, nil, 50)

        result = @repository.inflow(week: @week)

        assert_equal [ { source: "whatsapp", count: 7 }, { source: "direct", count: 2 } ], result[:sources]
        assert_equal 5, result[:cards_activated]
      end

      test "inflow is empty without any daily count" do
        assert_equal({ sources: [], cards_activated: 0 }, @repository.inflow(week: @week))
      end
    end
  end
end
