require "test_helper"

module Entities
  module Analytics
    # Pilotage produit, vague 2, Lot 0 : les portes « Bientôt disponible », liste fermée partagée par l'écriture de `feature_interest` et l'écran.
    class DoorTest < ActiveSupport::TestCase
      test "the doors of « Bientôt disponible » are the four of the mockup, a frozen closed list" do
        assert_equal %w[subscribe littera composa homework_ci], Door::ALL
        assert_predicate Door::ALL, :frozen?
        assert Door.valid?("littera")
        assert_not Door.valid?("practice")
        assert_not Door.valid?(nil)
      end
    end
  end
end
