require "test_helper"

# ADR appareil reconnu §4.6 : la purge quotidienne supprime les comptes de plus de 90 jours et les appareils vides, et trace son échec.
class Identity::PurgeKnownDevicesJobTest < ActiveJob::TestCase
  test "it purges accounts unused for 90 days, keeps recent ones, drops emptied devices and logs the count" do
    repository = Repositories::Identity::KnownDeviceRepository.new
    old_user = create_student
    recent_user = create_student
    repository.remember(token_digest: "old", user_id: old_user.id, at: 91.days.ago)
    repository.remember(token_digest: "recent", user_id: recent_user.id, at: 1.day.ago)

    logs = capture_log { assert_equal 1, Identity::PurgeKnownDevicesJob.perform_now }

    assert_equal [ recent_user.id ], Orm::Identity::KnownDeviceAccount.pluck(:user_id)
    assert_equal [ "recent" ], Orm::Identity::KnownDevice.pluck(:token_digest)
    assert_includes logs, "1 known device account(s) purged"
  end

  test "a failure is logged and raised, never swallowed" do
    logs = capture_log do
      assert_raises(ActiveRecord::StatementInvalid) do
        stub_any_instance(Repositories::Identity::KnownDeviceRepository, :purge_expired, ->(**) { raise ActiveRecord::StatementInvalid, "boom" }) do
          Identity::PurgeKnownDevicesJob.perform_now
        end
      end
    end

    assert_includes logs, "Identity::PurgeKnownDevicesJob failed: ActiveRecord::StatementInvalid"
  end

  test "it is scheduled every day" do
    entry = YAML.load_file(Rails.root.join("config/recurring.yml")).dig("production", "purge_known_devices")

    assert_equal "Identity::PurgeKnownDevicesJob", entry["class"]
    assert_match(/every day/, entry["schedule"])
  end

  private

  def capture_log
    io = StringIO.new
    logger = ActiveSupport::Logger.new(io)
    Rails.logger.broadcast_to(logger)
    yield
    io.string
  ensure
    Rails.logger.stop_broadcasting_to(logger)
  end
end
