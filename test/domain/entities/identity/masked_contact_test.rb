require "test_helper"

module Entities
  module Identity
    class MaskedContactTest < ActiveSupport::TestCase
      test "hides digits 6 to 8 and groups the rest by two" do
        assert_equal "05 84 2• •• 85", MaskedContact.of("0584285885")
        assert_equal "07 01 0• •• 04", MaskedContact.of("0701020304")
      end

      test "anything but ten digits has no mask, never a partial number" do
        [ nil, "", "070102030", "07010203040", "07 01 02 03 04", "07010203ab" ].each do |raw|
          assert_nil MaskedContact.of(raw), raw.inspect
        end
      end

      test "last_two gives the two closing digits for the accessible label" do
        assert_equal "85", MaskedContact.last_two("0584285885")
        assert_nil MaskedContact.last_two("12")
      end
    end
  end
end
