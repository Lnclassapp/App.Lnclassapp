require "test_helper"

module Entities
  module Analytics
    # « Ce qui a bougé » : leviers dont la variation dépasse ±10 %, triés par ampleur, 3 au plus.
    class LeverMovementTest < ActiveSupport::TestCase
      def lever(key, current, previous) = { key:, current:, previous: }

      test "only variations beyond 10 percent count, the biggest first" do
        result = LeverMovement.top([ lever(:activated, 111, 100), lever(:retention, 50, 100), lever(:teachers, 110, 100),
                                     lever(:classes, 130, 100) ])

        assert_equal %i[retention classes activated], result.pluck(:key)
        assert_equal %i[down up up], result.pluck(:direction)
        assert_in_delta(-50.0, result.first[:change], 0.001)
      end

      test "at most three lines" do
        levers = %i[a b c d].map { lever(it, 200, 100) }

        assert_equal 3, LeverMovement.top(levers).size
      end

      test "a lever without a base or without a value is ignored, never read as a change" do
        assert_empty LeverMovement.top([ lever(:a, 10, 0), lever(:b, nil, 10), lever(:c, 10, nil) ])
      end
    end
  end
end
