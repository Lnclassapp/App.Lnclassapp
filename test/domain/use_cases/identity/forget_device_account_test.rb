require "test_helper"

module UseCases
  module Identity
    # ADR appareil reconnu §4.6 : le compte affiché seul ; l'appareil disparaît avec son dernier compte.
    class ForgetDeviceAccountTest < ActiveSupport::TestCase
      test "forgets one account of the device by the digest of its token and tells how many remain" do
        devices = FakeKnownDevices.new(remaining: 2)

        result = ForgetDeviceAccount.new(devices:, digest_key: "key").call(token: "tok", public_id: "abc")

        assert_equal 2, result.value
        assert_equal [ [ Entities::Identity::SecretDigest.hmac("tok", key: "key"), "abc" ] ], devices.forgotten
      end

      test "without a token nothing is forgotten and nothing remains" do
        devices = FakeKnownDevices.new(remaining: 2)

        assert_equal 0, ForgetDeviceAccount.new(devices:, digest_key: "key").call(token: nil, public_id: "abc").value
        assert_empty devices.forgotten
      end
    end
  end
end
