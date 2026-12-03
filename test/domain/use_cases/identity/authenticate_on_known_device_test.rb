require "test_helper"

module UseCases
  module Identity
    # ADR appareil reconnu §4.5 : le compte est cherché parmi ceux de CET appareil, puis le cas d'usage d'authentification existant fait le reste.
    class AuthenticateOnKnownDeviceTest < ActiveSupport::TestCase
      class Devices < FakeKnownDevices
        attr_reader :asked

        def initialize(contact: nil) = (super(); @contact = contact)
        def contact_for(token_digest:, public_id:, at:) = (@asked = [ token_digest, public_id, at ]; @contact)
      end

      class SpyAuthenticate
        attr_reader :dto

        def call(dto:) = (@dto = dto; Shared::Result.failure(:invalid, errors: Authenticate::INVALID))
      end

      NOW = Time.zone.local(2026, 12, 2, 9, 0)
      Clock = Struct.new(:now)

      def use_case(devices, authenticate)
        AuthenticateOnKnownDevice.new(devices:, authenticate:, digest_key: "key", clock: Clock.new(NOW))
      end

      test "authenticates with the number of the account, the pin and the request context" do
        authenticate = SpyAuthenticate.new
        devices = Devices.new(contact: "0584212385")

        use_case(devices, authenticate).call(token: "tok", public_id: "pid", pin: "2468", ip: "10.0.0.1", user_agent: "UA", client: "android_student")

        assert_equal [ Entities::Identity::SecretDigest.hmac("tok", key: "key"), "pid", NOW ], devices.asked
        assert_equal %w[0584212385 2468 10.0.0.1 UA android_student], authenticate.dto.then { [ it.contact, it.pin, it.ip, it.user_agent, it.client ] }
      end

      test "a public id of another device answers like a wrong code and authenticates nobody" do
        authenticate = SpyAuthenticate.new

        result = use_case(Devices.new(contact: nil), authenticate).call(token: "tok", public_id: "foreign", pin: "2468", ip: "10.0.0.1", user_agent: "UA")

        assert_equal :invalid, result.code
        assert_equal Authenticate::INVALID, result.errors
        assert_nil authenticate.dto
      end

      test "without a token the answer is the wrong code too" do
        authenticate = SpyAuthenticate.new

        result = use_case(Devices.new(contact: "0584212385"), authenticate).call(token: nil, public_id: "pid", pin: "2468", ip: "10.0.0.1", user_agent: "UA")

        assert_equal Authenticate::INVALID, result.errors
        assert_nil authenticate.dto
      end
    end
  end
end
