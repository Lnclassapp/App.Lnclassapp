require "test_helper"

module Entities
  module Identity
    class KnownDeviceTest < ActiveSupport::TestCase
      def account(public_id, first_name = "Awa")
        KnownDeviceAccount.new(public_id:, user_id: 1, first_name:, masked_contact: "05 84 2• •• 85", last_used_at: Time.current)
      end

      test "the first account is the one shown, the others are behind the switch" do
        device = KnownDevice.new(id: 1, accounts: [ account("a" * 14, "Awa"), account("b" * 14, "Koffi") ])

        assert_equal "Awa", device.primary.first_name
        assert_equal [ "Koffi" ], device.others.map(&:first_name)
        assert_not device.empty?
      end

      test "a device without account is empty" do
        assert_predicate KnownDevice.new(id: 1, accounts: []), :empty?
        assert_nil KnownDevice.new(id: 1, accounts: []).primary
      end

      test "an account shows the initial of its first name" do
        assert_equal "É", account("a" * 14, "élodie").initial
      end

      test "the limits are 3 accounts and 90 days" do
        assert_equal 3, KnownDevice::MAX_ACCOUNTS
        assert_equal 90.days, KnownDevice::RETENTION
      end
    end
  end
end
