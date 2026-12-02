require "test_helper"

module UseCases
  module Identity
    # ADR appareil reconnu §4.2, §4.4 : les comptes retenus sur l'appareil du jeton, prénom et numéro masqué seulement.
    class ListDeviceAccountsTest < ActiveSupport::TestCase
      class Devices < FakeKnownDevices
        attr_reader :looked_up

        def initialize(device: nil) = (super(); @device = device)
        def find_by_token_digest(token_digest:, at:) = (@looked_up = [ token_digest, at ]; @device)
      end

      NOW = Time.zone.local(2026, 12, 2, 9, 0)
      Clock = Struct.new(:now)

      test "reads the device by the digest of the token, never the token itself" do
        device = Entities::Identity::KnownDevice.new(id: 1, accounts: [])
        devices = Devices.new(device:)

        result = ListDeviceAccounts.new(devices:, digest_key: "key", clock: Clock.new(NOW)).call(token: "tok")

        assert_same device, result.value
        assert_equal [ Entities::Identity::SecretDigest.hmac("tok", key: "key"), NOW ], devices.looked_up
      end

      test "without a token there is no device and the repository is not asked" do
        devices = Devices.new

        assert_nil ListDeviceAccounts.new(devices:, digest_key: "key", clock: Clock.new(NOW)).call(token: nil).value
        assert_nil devices.looked_up
      end

      test "an unknown token has no device" do
        assert_nil ListDeviceAccounts.new(devices: Devices.new, digest_key: "key", clock: Clock.new(NOW)).call(token: "tok").value
      end
    end
  end
end
