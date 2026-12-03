require "test_helper"

module UseCases
  module Identity
    class PurgeKnownDevicesTest < ActiveSupport::TestCase
      test "purges what the device repository holds past retention, as of now" do
        devices = FakeKnownDevices.new
        now = Time.utc(2026, 12, 2, 3)

        result = PurgeKnownDevices.new(devices:).call(at: now)

        assert_equal 2, result.value
        assert_equal [ now ], devices.purged
      end
    end
  end
end
