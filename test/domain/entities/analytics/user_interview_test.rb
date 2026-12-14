require "test_helper"

module Entities
  module Analytics
    # ADR « temps passé et suivi des entretiens » : contacté, entretien fait, notes de 2 000 caractères au plus.
    class UserInterviewTest < ActiveSupport::TestCase
      AT = Time.utc(2026, 12, 10, 9)

      def blank = UserInterview.new(user_id: 7)

      test "a new follow-up is in the state none" do
        assert_equal :none, blank.state
      end

      test "contact sets contacted_at, the author and the state contacted, without mutating the original" do
        interview = blank
        contacted = interview.contact(at: AT, by: 3)

        assert_equal :contacted, contacted.state
        assert_equal AT, contacted.contacted_at
        assert_equal 3, contacted.updated_by_id
        assert_equal AT, contacted.updated_at
        assert_equal :none, interview.state
      end

      test "interview sets interviewed_at and also contacted_at when empty" do
        done = blank.interview(at: AT, by: 3)

        assert_equal :interviewed, done.state
        assert_equal AT, done.interviewed_at
        assert_equal AT, done.contacted_at
      end

      test "contact and interview never rewrite a date already set" do
        first = Time.utc(2026, 12, 1)
        done = blank.contact(at: first, by: 3).interview(at: first + 86_400, by: 4)
        again = done.contact(at: AT, by: 5).interview(at: AT, by: 5)

        assert_equal [ first, first + 86_400, 5 ], [ again.contacted_at, again.interviewed_at, again.updated_by_id ]
      end

      test "interview keeps an earlier contacted_at" do
        earlier = Time.utc(2026, 12, 1)
        done = blank.contact(at: earlier, by: 3).interview(at: AT, by: 3)

        assert_equal earlier, done.contacted_at
        assert_equal AT, done.interviewed_at
      end

      test "write_notes returns the updated interview" do
        result = blank.write_notes("Très motivé", at: AT, by: 3)

        assert_predicate result, :success?
        assert_equal "Très motivé", result.value.notes
        assert_equal 3, result.value.updated_by_id
      end

      test "write_notes accepts exactly 2000 characters and refuses 2001" do
        assert_predicate blank.write_notes("a" * 2000, at: AT, by: 3), :success?

        result = blank.write_notes("a" * 2001, at: AT, by: 3)

        assert_predicate result, :failure?
        assert_equal :invalid, result.code
        assert_equal :too_long, result.errors[:notes]
      end
    end
  end
end
