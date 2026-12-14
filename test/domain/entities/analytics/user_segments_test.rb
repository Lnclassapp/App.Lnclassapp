require "test_helper"

module Entities
  module Analytics
    # ADR « temps passé et suivi des entretiens » : les segments de l'onglet « Utilisateurs » et leurs seuils figés.
    class UserSegmentsTest < ActiveSupport::TestCase
      test "the five segments and their thresholds are frozen" do
        assert_equal %i[new_7d active inactive_14d never_active heavy], UserSegments::SEGMENTS
        assert_equal 10, UserSegments::HEAVY_DAYS
        assert_equal 7, UserSegments::ACTIVE_WINDOW
        assert_equal 14, UserSegments::INACTIVE_AFTER
        assert_equal 7, UserSegments::NEW_WINDOW
        assert_equal 90, UserSegments::NEVER_ACTIVE_MAX_AGE
      end

      test "parse returns the symbol of a known segment" do
        UserSegments::SEGMENTS.each { |segment| assert_equal segment, UserSegments.parse(segment.to_s) }
      end

      test "parse returns nil for an unknown text or a non-string" do
        assert_nil UserSegments.parse("admin")
        assert_nil UserSegments.parse("")
        assert_nil UserSegments.parse(nil)
        assert_nil UserSegments.parse(:heavy)
        assert_nil UserSegments.parse([ "heavy" ])
        assert_nil UserSegments.parse({ "a" => "b" })
      end
    end
  end
end
