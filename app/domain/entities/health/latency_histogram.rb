# 🧠 DOMAINE · Entities::Health::LatencyHistogram
# Rôle : histogramme de durées à seuils fixes (fusionnable entre heures et processus), p50/p95 interpolés, part sous un seuil exacte ; Ruby pur
# ADR  : 0155 (§4.1, §6)
module Entities
  module Health
    # Onze classes : ]0, 100], ]100, 200], … ]3000, 10000] et au-delà de 10 s. Chaque classe compte les durées qu'elle contient
    # (pas un cumul), ce qui est la forme des colonnes `le_*` et `gt_10000` de `health_samples`. Un histogramme s'additionne,
    # un percentile non : on additionne les classes, puis on lit le percentile.
    class LatencyHistogram
      BOUNDS_MS = [ 100, 200, 300, 500, 750, 1000, 1500, 2000, 3000, 10_000 ].freeze
      CLASSES = BOUNDS_MS.size + 1

      def self.from_counts(counts)
        raise ArgumentError, "expected #{CLASSES} counts, got #{counts.size}" unless counts.size == CLASSES

        new(counts)
      end

      def initialize(counts = Array.new(CLASSES, 0))
        @counts = counts.dup
      end

      # Un histogramme qu'on remplit : `add` le change, `merge` en rend un nouveau.
      def add(ms)
        @counts[BOUNDS_MS.index { ms <= it } || BOUNDS_MS.size] += 1
        self
      end

      def merge(other) = self.class.new(counts.zip(other.counts).map(&:sum))

      def counts = @counts.dup

      def total = @counts.sum

      # Percentile `fraction` (0..1) en ms, interpolé dans la classe qui contient son rang ; nil sans aucune mesure. Dans la classe
      # ouverte (au-delà de 10 s) on ne sait rien de plus que « au moins 10 000 » : c'est ce qu'on rend.
      def percentile(fraction)
        raise ArgumentError, "fraction must be within 0..1, got #{fraction}" unless (0..1).cover?(fraction)
        return if total.zero?

        rank = fraction * total
        before = 0
        @counts.each_with_index do |count, index|
          if count.positive? && before + count >= rank
            floor = index.zero? ? 0 : BOUNDS_MS[index - 1]
            return floor.to_f if index == BOUNDS_MS.size

            return floor + (BOUNDS_MS[index] - floor) * (rank - before) / count
          end
          before += count
        end
      end

      # Part des durées inférieures ou égales à `ms`, de 0 à 1 ; exacte parce que `ms` doit être un seuil de l'histogramme.
      def share_under(ms)
        raise ArgumentError, "#{ms} is not a bound of the histogram" unless BOUNDS_MS.include?(ms)
        return if total.zero?

        @counts.first(BOUNDS_MS.index(ms) + 1).sum.fdiv(total)
      end
    end
  end
end
