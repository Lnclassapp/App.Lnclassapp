require "test_helper"

module Repositories
  module Analytics
    class UsageDataEraserTest < ActiveSupport::TestCase
      test "erases the journal, the weekly rows and the facts of one user, and only theirs" do
        [ 1, 2 ].each do |id|
          log_signup(id, at: Date.new(2026, 12, 1))
          Orm::AnalyticsWeeklyActive.create!(week_start: Date.new(2026, 11, 30), user_id: id, role: "student")
          Orm::AnalyticsStudentFact.create!(user_id: id, signed_up_on: Date.new(2026, 12, 1), signed_up_at: Time.utc(2026, 12, 1, 12))
        end

        assert UsageDataEraser.new.erase_for(user_id: 1)

        [ Orm::AnalyticsEvent, Orm::AnalyticsWeeklyActive, Orm::AnalyticsStudentFact ].each do |model|
          assert_equal [ 2 ], model.pluck(:user_id), model.name
        end
      end

      test "erases the teacher fact of a deleted account, and only theirs" do
        [ 1, 2 ].each { |id| Orm::AnalyticsTeacherFact.create!(user_id: id, signed_up_on: Date.new(2026, 12, 1), active_offsets: [ 2 ]) }

        UsageDataEraser.new.erase_for(user_id: 1)

        assert_equal [ 2 ], Orm::AnalyticsTeacherFact.pluck(:user_id)
      end
    end
  end
end
