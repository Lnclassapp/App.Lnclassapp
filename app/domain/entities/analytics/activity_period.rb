# 🧠 DOMAINE · Entities::Analytics::ActivityPeriod
# Rôle : la période de l'onglet « Activité » (presets ou plage libre) ; lit des paramètres hostiles sans jamais échouer : 30 jours par défaut, ordre rétabli, plage bornée
# ADR  : XXXX (agrégat d'activité quotidienne) §4.4 · UDR : XXXX (cockpit, onglet Activité)
require "date"

module Entities
  module Analytics
    class ActivityPeriod
      PRESETS = %w[today yesterday 7d 30d 90d custom].freeze
      DEFAULT = "30d".freeze
      PRESET_DAYS = { "7d" => 7, "30d" => 30, "90d" => 90 }.freeze

      attr_reader :preset, :from, :to, :clamped_from

      # Tout ce qui n'est pas un texte lisible retombe sur 30 jours finissant aujourd'hui ; first_day : premier jour agrégé (nil si aucun).
      def self.from_params(period:, from:, to:, today:, first_day: nil)
        preset = period.is_a?(String) && PRESETS.include?(period) ? period : DEFAULT
        if preset == "custom"
          start = parse(from)
          stop = parse(to)
          return build(DEFAULT, today - 29, today, today:, first_day:) unless start && stop

          start, stop = stop, start if start > stop
          stop = today if stop > today
          start = stop if start > stop
          start = stop - (ActivityRules::MAX_RANGE_DAYS - 1) if (stop - start).to_i + 1 > ActivityRules::MAX_RANGE_DAYS
          build(preset, start, stop, today:, first_day:)
        else
          start, stop = preset_range(preset, today)
          build(preset, start, stop, today:, first_day:)
        end
      end

      def self.preset_range(preset, today)
        case preset
        when "today" then [ today, today ]
        when "yesterday" then [ today - 1, today - 1 ]
        else [ today - (PRESET_DAYS.fetch(preset) - 1), today ]
        end
      end

      def self.parse(value)
        return nil unless value.is_a?(String)

        Date.iso8601(value)
      rescue Date::Error
        nil
      end

      def self.build(preset, from, to, today:, first_day:)
        bound = first_day if first_day && from < first_day && first_day <= to
        new(preset:, from: bound || from, to:, today:, clamped_from: bound)
      end
      private_class_method :build, :preset_range, :parse

      def initialize(preset:, from:, to:, today:, clamped_from: nil)
        @preset = preset
        @from = from
        @to = to
        @today = today
        @clamped_from = clamped_from
      end

      def clamped? = !@clamped_from.nil?

      def includes_today? = @to == @today

      def label_key = "periods.#{@preset}"

      # Les jours de la période, du plus ancien au plus récent.
      def days = (@from..@to).to_a
    end
  end
end
