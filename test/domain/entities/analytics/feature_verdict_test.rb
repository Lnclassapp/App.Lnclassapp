require "test_helper"

module Entities
  module Analytics
    # Règle « Cœur, Pousser, Améliorer, Trop tôt » (PRD §4 bis) : seuils en constantes, jamais de verdict sans mesure.
    class FeatureVerdictTest < ActiveSupport::TestCase
      ADOPTION = FeatureVerdict::CORE_ADOPTION
      RETENTION = FeatureVerdict::RETENTION_FLOOR
      BASE = FeatureVerdict::MIN_BASE

      def verdict(adoption: ADOPTION, retention: RETENTION, base: BASE) = FeatureVerdict.call(adoption:, retention:, base:)

      test "the thresholds are written as constants" do
        assert_equal [ 40.0, 30.0, 30 ], [ ADOPTION, RETENTION, BASE ]
      end

      test "a feature used by 40 % or more whose users come back at 30 % or more is Core, both bounds included" do
        assert_equal :core, verdict
        assert_equal :core, verdict(adoption: 100.0, retention: 100.0)
      end

      test "a feature below 40 % adoption whose users come back at 30 % or more is to Push" do
        assert_equal :push, verdict(adoption: ADOPTION - 0.1)
        assert_equal :push, verdict(adoption: 0.0)
      end

      test "a feature whose users come back under 30 % is to Improve, whatever its adoption" do
        assert_equal :improve, verdict(retention: RETENTION - 0.1)
        assert_equal :improve, verdict(adoption: 90.0, retention: 0.0)
        assert_equal :improve, verdict(adoption: 5.0, retention: 10.0)
      end

      test "it is Too early under 30 users in the segment, 30 included, or without a S+4 retention" do
        assert_equal :too_early, verdict(base: BASE - 1)
        assert_equal :too_early, verdict(base: 0, adoption: 0.0)
        assert_equal :too_early, verdict(retention: nil)
        assert_equal :core, verdict(base: BASE)
      end

      test "without any adoption measured there is no verdict, never a made-up one" do
        assert_nil verdict(adoption: nil)
        assert_nil verdict(adoption: nil, retention: nil, base: 0)
        assert_nil verdict(base: nil)
      end

      test "the verdicts are a closed list" do
        assert_equal %i[core push improve too_early], FeatureVerdict::ALL
      end
    end
  end
end
