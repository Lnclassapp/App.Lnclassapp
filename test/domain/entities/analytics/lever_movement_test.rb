require "test_helper"

module Entities
  module Analytics
    # « Ce qui a bougé » : leviers dont la variation dépasse ±10 %, triés par ampleur, 3 au plus.
    class LeverMovementTest < ActiveSupport::TestCase
      def lever(key, current, previous, **more) = { key:, current:, previous:, **more }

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

      test "a rate lever is told in points: 40 then 50 is +10 points, 50 then 40 is −10 points" do
        up, down = [ LeverMovement.top([ lever(:retention, 50.0, 40.0, unit: :points) ]).first,
                     LeverMovement.top([ lever(:retention, 40.0, 50.0, unit: :points) ]).first ]

        assert_equal [ :points, 10.0, :up ], [ up[:unit], up[:points], up[:direction] ]
        assert_equal [ :points, -10.0, :down ], [ down[:unit], down[:points], down[:direction] ]
        assert_in_delta 25.0, up[:change], 0.001 # le seuil de ±10 % reste relatif ; seul le dire change
      end

      test "a count lever is told in percent, its points are not carried" do
        move = LeverMovement.top([ lever(:teachers, 120, 100) ]).first

        assert_equal :percent, move[:unit]
        assert_nil move[:points]
      end

      test "a rate lever that moves by less than half a point is not a line (it would read 0 points)" do
        assert_empty LeverMovement.top([ lever(:retention, 4.4, 4.0, unit: :points) ])
        assert_equal [ :retention ], LeverMovement.top([ lever(:retention, 4.5, 4.0, unit: :points) ]).pluck(:key)
      end

      test "a lever without a base or without a value is ignored, never read as a change" do
        assert_empty LeverMovement.top([ lever(:a, 10, 0), lever(:b, nil, 10), lever(:c, 10, nil) ])
      end
    end
  end
end
