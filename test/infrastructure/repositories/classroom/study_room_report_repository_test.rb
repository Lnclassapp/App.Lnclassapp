require "test_helper"

module Repositories
  module Classroom
    class StudyRoomReportRepositoryTest < ActiveSupport::TestCase
      setup do
        classroom = create_classroom(study_room_pilot: true)
        @author = create_student(classroom:)
        @reporter = create_student(classroom:)
        @post = Orm::StudyRoomPost.create!(classroom:, kind: "message", body: "Bonjour", author_id: @author.id)
        @repository = StudyRoomReportRepository.new
      end

      test "records one report even when the same author reports twice" do
        assert_difference "Orm::StudyRoomReport.count", 1 do
          2.times { assert_predicate @repository.report(post_id: @post.id, reporter_id: @reporter.id), :success? }
        end
      end

      test "refuses a hidden or unknown post" do
        @post.update!(hidden_at: Time.current, hidden_by_id: @author.id)

        assert_equal :not_found, @repository.report(post_id: @post.id, reporter_id: @reporter.id).code
        assert_equal :not_found, @repository.report(post_id: 0, reporter_id: @reporter.id).code
        assert_equal 0, Orm::StudyRoomReport.count
      end
    end
  end
end
