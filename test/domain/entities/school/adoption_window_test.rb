require "test_helper"

# UDR accueil direction §3.1 : la fenêtre de lecture de l'accueil, les 7 derniers jours glissants, aujourd'hui compris,
# et les 7 jours d'avant pour la variation.
module Entities
  module School
    class AdoptionWindowTest < ActiveSupport::TestCase
      test "the current span is the 7 days ending today, today included" do
        window = AdoptionWindow.ending(Date.new(2026, 12, 9))

        assert_equal [ Date.new(2026, 12, 3), Date.new(2026, 12, 9) ], [ window.current.from, window.current.to ]
      end

      test "the previous span is the 7 days before the current one, with no gap" do
        window = AdoptionWindow.ending(Date.new(2026, 12, 9))

        assert_equal [ Date.new(2026, 11, 26), Date.new(2026, 12, 2) ], [ window.previous.from, window.previous.to ]
      end

      test "a span covers its two ends and nothing outside" do
        span = AdoptionWindow.ending(Date.new(2026, 12, 9)).current

        assert_equal [ false, true, true, false ], [ Date.new(2026, 12, 2), Date.new(2026, 12, 3), Date.new(2026, 12, 9), Date.new(2026, 12, 10) ].map { span.cover?(it) }
      end

      test "the window crosses a month and a year" do
        window = AdoptionWindow.ending(Date.new(2027, 1, 3))

        assert_equal [ Date.new(2026, 12, 28), Date.new(2026, 12, 21) ], [ window.current.from, window.previous.from ]
      end
    end
  end
end
