require "test_helper"

module Entities
  module Analytics
    # Pilotage produit, vague 2, Lot 0 : les sept fonctionnalités de l'écran « Fonctionnalités » (liste fermée), l'événement qui compte
    # comme un usage de chacune, et les portes « Bientôt disponible ».
    class FeatureTest < ActiveSupport::TestCase
      test "the features are the seven of the screen, a frozen closed list" do
        assert_equal %i[assignments practice revision_sheets study_rooms offline_copies notifications announcements], Feature::ALL
        assert_predicate Feature::ALL, :frozen?
      end

      test "a feature is recognised by its key, as a symbol or a text, and nothing else" do
        assert Feature.valid?(:practice)
        assert Feature.valid?("study_rooms")
        assert_not Feature.valid?("billing")
        assert_not Feature.valid?(nil)
        assert_not Feature.valid?([ "practice" ])
      end
    end
  end
end
