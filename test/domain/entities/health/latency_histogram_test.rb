require "test_helper"

module Entities
  module Health
    # ADR-0155 §4.1, §7 : histogramme à seuils fixes, fusionnable ; p50 et p95 interpolés dans leur classe, part « sous 1,5 s » exacte.
    class LatencyHistogramTest < ActiveSupport::TestCase
      def histogram(*durations) = durations.each_with_object(LatencyHistogram.new) { |ms, h| h.add(ms) }

      test "the bounds are the ten thresholds of the ADR, and the last class has none" do
        assert_equal [ 100, 200, 300, 500, 750, 1000, 1500, 2000, 3000, 10_000 ], LatencyHistogram::BOUNDS_MS
        assert_equal 11, LatencyHistogram.new.counts.size
      end

      test "a duration falls in the class whose bound is the first one at or above it" do
        h = histogram(0, 100, 101, 200, 1500, 1501, 10_000, 10_001, 60_000)

        assert_equal [ 2, 2, 0, 0, 0, 0, 1, 1, 0, 1, 2 ], h.counts
        assert_equal 9, h.total
      end

      test "a negative duration lands in the first class" do
        assert_equal 1, histogram(-5).counts.first
      end

      test "the counts handed out are a copy" do
        h = histogram(50)
        h.counts[0] = 99

        assert_equal 1, h.counts.first
      end

      test "an empty histogram has no percentile and no share" do
        h = LatencyHistogram.new

        assert_equal 0, h.total
        assert_nil h.percentile(0.95)
        assert_nil h.share_under(1500)
      end

      test "the percentile is interpolated inside the class that holds it" do
        # 10 durées entre 300 et 500 ms (classe ]300, 500]) : le p50 est à mi-classe.
        h = histogram(*Array.new(10, 400))

        assert_in_delta 400.0, h.percentile(0.5)
        assert_in_delta 480.0, h.percentile(0.9)
      end

      test "the p95 of ninety fast and ten slow requests sits in the slow class" do
        h = histogram(*Array.new(90, 50), *Array.new(10, 1800)) # 10 dans ]1500, 2000]

        assert_in_delta 55.56, h.percentile(0.5), 0.01 # rang 50 sur 90 dans la première classe : 100 × 50/90
        # rang 95 : 90 avant la classe lente, 5 sur 10 dans la classe : 1500 + 500 × 0,5.
        assert_in_delta 1750.0, h.percentile(0.95)
      end

      test "the percentile at the borders: 0 is the floor of the first used class, 1 the ceiling of the last" do
        h = histogram(150, 150, 450)

        assert_in_delta 100.0, h.percentile(0)
        assert_in_delta 500.0, h.percentile(1)
      end

      test "a percentile that falls beyond 10 s answers 10 000, the floor of the open class" do
        h = histogram(12_000, 15_000)

        assert_in_delta 10_000.0, h.percentile(0.95)
        assert_in_delta 10_000.0, h.percentile(0)
      end

      test "a percentile outside 0..1 is refused" do
        assert_raises(ArgumentError) { histogram(10).percentile(1.01) }
        assert_raises(ArgumentError) { histogram(10).percentile(-0.1) }
      end

      test "the share under 1.5 s is exact, the bound included" do
        h = histogram(*Array.new(6, 1500), *Array.new(3, 1501), 100)

        assert_in_delta 0.7, h.share_under(1500)
        assert_in_delta 0.0, histogram(1501).share_under(1500)
        assert_in_delta 1.0, histogram(1500, 1).share_under(1500)
      end

      test "the share is only exact at a bound: any other threshold is refused" do
        assert_raises(ArgumentError) { histogram(10).share_under(1400) }
        assert_in_delta 1.0, histogram(10).share_under(100)
      end

      test "two histograms merge by adding their classes, neither is changed" do
        a = histogram(50, 400)
        b = histogram(50, 12_000)
        merged = a.merge(b)

        assert_equal [ 2, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1 ], merged.counts
        assert_equal 2, a.total
        assert_equal 2, b.total
      end

      test "it is rebuilt from the eleven counts of a row, and refuses any other size" do
        h = LatencyHistogram.from_counts([ 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11 ])

        assert_equal 66, h.total
        assert_raises(ArgumentError) { LatencyHistogram.from_counts([ 1, 2 ]) }
      end
    end
  end
end
