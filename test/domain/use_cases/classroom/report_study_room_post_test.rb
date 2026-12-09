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

      NOW = Time.utc(2026, 12, 9, 9)
      Clock = Data.define(:now)

      setup { @log = FakeEventLog.new }

      def use_case(reports) = ReportStudyRoomPost.new(policy: ->(reporter_id) { reporter_id.present? }, reports:, event_log: @log, clock: Clock.new(NOW))

      def actor(role: :student) = Entities::Identity::Actor.new(user_id: 7, role:, school_id: 3)

      test "a report is recorded" do
        reports = FakeReports.new
        result = use_case(reports).call(post_id: 1, reporter_id: 7, actor:, kind: "private")

        assert_predicate result, :success?
        assert_equal [ [ 1, 7 ] ], reports.rows
      end

      test "the same author reporting twice leaves a single report" do
        reports = FakeReports.new
        2.times { assert_predicate use_case(reports).call(post_id: 1, reporter_id: 7, actor:, kind: "private"), :success? }

        assert_equal 1, reports.rows.size
      end

      test "a hidden post is refused as not found" do
        result = use_case(FakeReports.new(hidden: [ 1 ])).call(post_id: 1, reporter_id: 7, actor: actor, kind: "classroom")

        assert_equal :not_found, result.code
        assert_empty @log.events
      end

      test "an unidentified reporter is forbidden" do
        result = use_case(FakeReports.new).call(post_id: 1, reporter_id: nil, actor: actor, kind: "classroom")

        assert_equal :forbidden, result.code
        assert_empty @log.events
      end

      # Lot E5 (pilotage-produit) : study_room_reported, une fois par message et par auteur ; ni le message ni son auteur n'y sont.
      test "a report writes study_room_reported once per post and reporter, with the room kind only" do
        2.times { assert_predicate use_case(FakeReports.new).call(post_id: 1, reporter_id: 7, actor:, kind: "classroom", classroom_id: 5), :success? }

        event = @log.named("study_room_reported").sole
        assert_equal [ 7, "student", 3, 5, "srrep:1:7", { "kind" => "classroom" }, NOW ],
                     [ event.user_id, event.role, event.school_id, event.classroom_id, event.dedup_key, event.properties, event.occurred_at ]
      end

      test "a free room kind is refused without writing" do
        reports = FakeReports.new

        assert_equal :invalid, use_case(reports).call(post_id: 1, reporter_id: 7, actor:, kind: "Jean 0700000000").code

        assert_empty reports.rows
        assert_empty @log.events
      end
    end
  end
end
