require "test_helper"

module Queries
  module Identity
    class GrowthActivityQueryTest < ActiveSupport::TestCase
      test "two completed sessions by one learner give one callable contact and one activation" do
        now = Time.current
        pupil = create_student(classroom: create_classroom, created_at: now - 10.days)
        visit = Orm::GrowthVisit.record(source: "WhatsApp", campaign: "bac")
        visit.update!(student_id: pupil.id, created_at: now - 10.days)
        2.times do
          create_exercise_session(student: pupil, exercise: create_exercise, status: "completed", score_percent: 0,
                                  started_at: now - 9.days, completed_at: now - 9.days + 2.minutes)
        end
        query = GrowthActivityQuery.new
        filters = { from: now - 12.days, to: now, source: "whatsapp", campaign: "bac" }
        report = query.call(**filters, now:)
        assert_equal [ 2, 1 ], report[:events].fetch("complete").values_at("events", "learners")
        assert_equal [ 1, 1, 1, 1 ], report[:channels].sole.values_at("visits", "signups", "activated", "eligible")
        assert_equal [ pupil.id ], query.contacts(**filters, kind: "complete", after_id: 0).pluck("id")
        assert_empty query.contacts(**filters, kind: "complete", after_id: pupil.id)
        assert_empty query.call(**filters.merge(source: "facebook"), now:).fetch(:channels)
      end
    end
  end
end
