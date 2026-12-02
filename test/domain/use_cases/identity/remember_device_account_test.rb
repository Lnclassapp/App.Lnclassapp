require "test_helper"

module UseCases
  module Identity
    # ADR appareil reconnu §4.1, §4.3 : un jeton tiré au besoin, seul son haché part en base.
    class RememberDeviceAccountTest < ActiveSupport::TestCase
      NOW = Time.utc(2026, 12, 2, 9)
      Clock = Struct.new(:now)

      setup { @devices = FakeKnownDevices.new }

      def remember(token: nil, user_id: 7)
        RememberDeviceAccount.new(devices: @devices, digest_key: "key", clock: Clock.new(NOW)).call(token:, user_id:)
      end

      test "without a token it draws a fresh one and stores only its digest" do
        result = remember

        assert result.success?
        token = result.value
        assert_operator token.length, :>=, 43
        assert_equal [ [ Entities::Identity::SecretDigest.hmac(token, key: "key"), 7, NOW ] ], @devices.remembered
        assert_not_includes @devices.remembered.flatten, token
      end

      test "with a token it keeps it and attaches the account to the same device" do
        result = remember(token: "kept-token")

        assert_equal "kept-token", result.value
        assert_equal Entities::Identity::SecretDigest.hmac("kept-token", key: "key"), @devices.remembered.first.first
      end

      test "a blank token is replaced" do
        assert_not_equal "", remember(token: "").value
      end
    end
  end
end
