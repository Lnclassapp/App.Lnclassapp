require "test_helper"

module UseCases
  module Classroom
    # ADR-0153 : signaler un message de la Récré est idempotent par auteur ; un message masqué est introuvable.
    class ReportStudyRoomPostTest < ActiveSupport::TestCase
      class FakeReports
        include Ports::Classroom::StudyRoomReportRepositoryPort

        attr_reader :rows

        def initialize(hidden: [])
          @hidden = hidden
          @rows = []
        end

        def report(post_id:, reporter_id:)
          return ::Shared::Result.failure(:not_found) if @hidden.include?(post_id)

          @rows |= [ [ post_id, reporter_id ] ]
          ::Shared::Result.success
        end
      end

      def use_case(reports) = ReportStudyRoomPost.new(policy: ->(reporter_id) { reporter_id.present? }, reports:)

      test "a report is recorded" do
        reports = FakeReports.new
        result = use_case(reports).call(post_id: 1, reporter_id: 7)

        assert_predicate result, :success?
        assert_equal [ [ 1, 7 ] ], reports.rows
      end

      test "the same author reporting twice leaves a single report" do
        reports = FakeReports.new
        2.times { assert_predicate use_case(reports).call(post_id: 1, reporter_id: 7), :success? }

        assert_equal 1, reports.rows.size
      end

      test "a hidden post is refused as not found" do
        result = use_case(FakeReports.new(hidden: [ 1 ])).call(post_id: 1, reporter_id: 7)

        assert_equal :not_found, result.code
      end

      test "an unidentified reporter is forbidden" do
        result = use_case(FakeReports.new).call(post_id: 1, reporter_id: nil)

        assert_equal :forbidden, result.code
      end
    end
  end
end
