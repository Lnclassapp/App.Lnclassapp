require "test_helper"

module Entities
  module Analytics
    # PRD « 10 à appeler » : 4 gros utilisateurs, 3 nouveaux, 3 décrocheurs, stable dans la semaine, complétée quand une raison manque.
    class CallListTest < ActiveSupport::TestCase
      MONDAY = Date.new(2026, 12, 7)

      def usage(id)
        UserUsage.new(public_id: "USR#{id}", user_id: id, first_name: "P#{id}", last_name: "N", role: "student", contact: "0100000000",
                      school_name: nil, classroom_name: nil, other_schools_count: 0, signed_up_on: Date.new(2026, 1, 1), last_active_on: nil,
                      last_active_beyond_window: false, active_days_30: 0, exercises_completed: 0, seconds_7: nil, seconds_30: nil, app: nil,
                      origin_source: nil, origin_campaign: nil, interview_state: :none)
      end

      def people(range) = range.map { usage(it) }

      def draw(candidates = nil, monday: MONDAY, **named) = CallList.draw(candidates: candidates || named, week_monday: monday)

      def reasons(list) = list.map(&:reason).tally

      test "ten people: four heavy users, three new, three who dropped" do
        list = draw(heavy: people(1..20), new: people(21..40), dropped: people(41..60))

        assert_equal 10, list.size
        assert_equal({ heavy: 4, new: 3, dropped: 3 }, reasons(list))
        assert_equal 10, list.map { it.usage.public_id }.uniq.size
      end

      test "the draw is the same all week and changes with the Monday" do
        candidates = { heavy: people(1..30), new: people(31..60), dropped: people(61..90) }

        assert_equal draw(candidates), draw(candidates)
        refute_equal draw(candidates).map { it.usage.public_id }, draw(candidates, monday: MONDAY + 7).map { it.usage.public_id }
      end

      test "a person who fits two reasons is listed once" do
        shared = usage(1)
        list = draw(heavy: [ shared ] + people(2..10), new: [ shared ] + people(11..20), dropped: people(21..30))

        assert_equal 1, list.count { it.usage.public_id == "USR1" }
        assert_equal 10, list.size
      end

      test "a missing reason is completed with the other reasons" do
        list = draw(heavy: people(1..20), new: [], dropped: people(41..60))

        assert_equal 10, list.size
        assert_operator reasons(list)[:heavy], :>=, 4
        assert_nil reasons(list)[:new]
      end

      test "fewer than ten candidates gives them all, once" do
        list = draw(heavy: people(1..2), new: people(3..3), dropped: [])

        assert_equal 3, list.size
      end

      test "no candidate gives an empty list" do
        assert_empty draw(heavy: [], new: [], dropped: [])
      end
    end
  end
end
