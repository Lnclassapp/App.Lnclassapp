require "test_helper"

# ADR-0140, amendment of 2026-12-30 : the old bucket may be switched off while old files still point to it.
class RetiredS3ServiceTest < ActiveSupport::TestCase
  def service(**stubs)
    ActiveStorage::Service.configure(:railway, railway: {
      service: "RetiredS3", bucket: "old", region: "auto", access_key_id: "x", secret_access_key: "x", stub_responses: stubs
    })
  end

  def network_down = Seahorse::Client::NetworkingError.new(SocketError.new("down"))

  test "a file on the switched-off bucket is absent, whole or by range, and the log says so" do
    old = service(get_object: "AccessDenied")

    logs = capture_log do
      assert_raises(ActiveStorage::FileNotFoundError) { old.download("k1") }
      assert_raises(ActiveStorage::FileNotFoundError) { old.download_chunk("k1", 0..9) }
    end

    assert_equal 2, logs.scan("bucket unreachable action=download key=k1 error=Aws::S3::Errors::AccessDenied").size
  end

  test "a network failure is an absent file too" do
    old = service
    old.client.client.stub_responses(:get_object, network_down)

    assert_raises(ActiveStorage::FileNotFoundError) { old.download("k1") }
  end

  test "deleting on the switched-off bucket does not raise, and the log keeps the key" do
    old = service(delete_object: "AccessDenied")

    logs = capture_log { assert_nothing_raised { old.delete("k2") } }

    assert_includes logs, "bucket unreachable action=delete key=k2"
  end

  test "deleting the variants of an image on the switched-off bucket does not raise either" do
    old = service(list_objects_v2: "AccessDenied")

    logs = capture_log { assert_nothing_raised { old.delete_prefixed("variants/k2/") } }

    assert_includes logs, "bucket unreachable action=delete_prefixed key=variants/k2/"
  end

  test "a reachable bucket still serves its files, and a failed upload still fails" do
    assert_equal "abc", service(get_object: { body: "abc" }).download("k3")
    assert_raises(Aws::S3::Errors::AccessDenied) { service(put_object: "AccessDenied").upload("k3", StringIO.new("abc")) }
  end
end
