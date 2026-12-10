require "test_helper"

module Repositories
  module Analytics
    # Adaptateur de UserInterviewPort : une ligne par utilisateur, upsert, entité en retour.
    class UserInterviewRepositoryTest < ActiveSupport::TestCase
      AT = Time.utc(2026, 12, 10, 14, 5)

      setup { @student, @member = create_student, create_team_member(second_factor: false) }

      def repo = UserInterviewRepository.new

      test "it implements the frozen port" do
        assert_includes UserInterviewRepository.ancestors, Ports::Analytics::UserInterviewPort
      end

      test "find is nil without follow-up" do
        assert_nil repo.find(user_id: @student.id)
      end

      test "save creates then updates the single row of the user" do
        first = Entities::Analytics::UserInterview.new(user_id: @student.id).contact(at: AT, by: @member.id)
        saved = repo.save(interview: first)

        assert_equal [ :contacted, @member.id ], [ saved.state, saved.updated_by_id ]

        later = saved.interview(at: AT + 3600, by: @member.id).write_notes("Très bien", at: AT + 3600, by: @member.id).value
        repo.save(interview: later)

        assert_equal 1, Orm::AnalyticsUserInterview.where(user_id: @student.id).count
        found = repo.find(user_id: @student.id)
        assert_equal [ :interviewed, "Très bien", AT, AT + 3600 ], [ found.state, found.notes, found.contacted_at, found.interviewed_at ]
        assert_instance_of Entities::Analytics::UserInterview, found
      end

      # Deux équipiers à la fois : une entité périmée qui n'a que des notes n'efface pas le suivi écrit entre-temps.
      test "saving a stale entity with only notes keeps the follow-up already written" do
        stale = Entities::Analytics::UserInterview.new(user_id: @student.id)
        repo.save(interview: Entities::Analytics::UserInterview.new(user_id: @student.id).contact(at: AT, by: @member.id))

        repo.save(interview: stale.write_notes("Rappeler", at: AT + 60, by: @member.id).value)

        found = repo.find(user_id: @student.id)
        assert_equal [ AT, "Rappeler", AT + 60 ], [ found.contacted_at, found.notes, found.updated_at ]
      end

      test "two writes from the same reading: the second is refused and the first notes are kept" do
        base = repo.save(interview: Entities::Analytics::UserInterview.new(user_id: @student.id).contact(at: AT, by: @member.id))
        mine = base.write_notes("Première version", at: AT + 60, by: @member.id).value
        theirs = base.write_notes("Seconde version", at: AT + 120, by: @member.id).value

        assert_equal "Première version", repo.save(interview: mine, expected_updated_at: base.updated_at).notes
        assert_nil repo.save(interview: theirs, expected_updated_at: base.updated_at)
        assert_equal "Première version", repo.find(user_id: @student.id).notes
      end

      test "a write expecting no row is refused once a row exists" do
        fresh = Entities::Analytics::UserInterview.new(user_id: @student.id).contact(at: AT, by: @member.id)

        assert_instance_of Entities::Analytics::UserInterview, repo.save(interview: fresh, expected_updated_at: nil)
        assert_nil repo.save(interview: fresh.write_notes("x", at: AT + 1, by: @member.id).value, expected_updated_at: nil)
      end

      test "saving without notes keeps the notes, saving an empty text erases them" do
        repo.save(interview: Entities::Analytics::UserInterview.new(user_id: @student.id).write_notes("avant", at: AT, by: @member.id).value)
        repo.save(interview: Entities::Analytics::UserInterview.new(user_id: @student.id).contact(at: AT + 60, by: @member.id))

        assert_equal "avant", repo.find(user_id: @student.id).notes

        repo.save(interview: Entities::Analytics::UserInterview.new(user_id: @student.id).write_notes("", at: AT + 120, by: @member.id).value)

        assert_equal "", repo.find(user_id: @student.id).notes
      end
    end
  end
end
