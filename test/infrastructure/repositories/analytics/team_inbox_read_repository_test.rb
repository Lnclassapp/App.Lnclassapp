require "test_helper"

module Repositories
  module Analytics
    # Pilotage produit, vague 2, Lot H : l'adaptateur du port de l'accueil de l'équipe relaie chaque lecture à la query, limitée aux sortes permises.
    class TeamInboxReadRepositoryTest < ActiveSupport::TestCase
      def deletion(student) = Orm::AccountDeletionRequest.create!(user: student, requested_on: Date.current - 2, recorded_by: student)

      test "it implements the frozen port" do
        assert_includes TeamInboxReadRepository.ancestors, Ports::Analytics::TeamInboxReadPort
      end

      test "pending items answer every kind by default" do
        deletion(create_student)
        create_join_request

        assert_equal %i[deletion_request pending_teacher].sort, TeamInboxReadRepository.new.pending_items(limit: 5).map(&:kind).sort
      end

      test "pending items answer only the kinds the reader may treat" do
        deletion(create_student)
        create_join_request

        repository = TeamInboxReadRepository.new(kinds: %i[pending_teacher])

        assert_equal %i[pending_teacher], repository.pending_items(limit: 5).map(&:kind)
      end

      test "the figures are relayed to the query" do
        log_signup(1, at: Date.new(2026, 12, 9))
        log_event("exercise_completed", at: Date.new(2026, 12, 9), user_id: 1)
        repository = TeamInboxReadRepository.new

        assert_equal 1, repository.signups_on(date: Date.new(2026, 12, 9))
        assert_equal 1, repository.learners_between(from: Date.new(2026, 12, 9), to: Date.new(2026, 12, 9))
        assert_nil repository.learners_between(from: Date.new(2026, 12, 1), to: Date.new(2026, 12, 2))
        assert_equal 0, repository.at_risk_schools_count(week: Entities::Analytics::SchoolWeek.new(monday: Date.new(2026, 11, 30)))
      end
    end
  end
end
