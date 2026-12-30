require "test_helper"
require_relative "../support/environment_probe"

# ADR-0047 : files on the Railway bucket of the environment, served through the application.
class StorageTest < ActiveSupport::TestCase
  test "production stores files on the Railway bucket, served in proxy mode" do
    storage = EnvironmentProbe.run("production", <<~RUBY)
      service = ActiveStorage::Blob.service
      { "name" => service.name.to_s, "class" => service.class.name, "bucket" => service.bucket.name,
        "endpoint" => service.client.client.config.endpoint.to_s,
        "route" => Rails.application.config.active_storage.resolve_model_to_route.to_s }
    RUBY

    assert_equal "railway", storage["name"]
    assert_equal "ActiveStorage::Service::RetiredS3Service", storage["class"]
    assert_equal "lnclass-probe", storage["bucket"]
    assert_equal "https://t3.storageapi.dev", storage["endpoint"]
    assert_equal "rails_storage_proxy", storage["route"]
  end

  # ADR-0140, amendment of 2026-12-30. The files written on the bucket before it keep their service, so it stays configured.
  test "the production on the VPS stores files on its volume, still served in proxy mode, and keeps the bucket declared" do
    app = YAML.load_file(Rails.root.join("deploy/hostinger/compose.yaml"), aliases: true).dig("services", "app")
    env = app.fetch("environment").slice("ACTIVE_STORAGE_SERVICE", "ACTIVE_STORAGE_VOLUME").merge("RAILWAY_ENVIRONMENT_NAME" => "production")
    storage = EnvironmentProbe.run("production", <<~RUBY, env:)
      service = ActiveStorage::Blob.service
      { "class" => service.class.name, "root" => service.root.to_s, "old" => ActiveStorage::Blob.services.fetch("railway").class.name,
        "route" => Rails.application.config.active_storage.resolve_model_to_route.to_s }
    RUBY

    assert_equal "ActiveStorage::Service::DiskService", storage["class"]
    assert_equal Rails.root.join("storage").to_s, storage["root"]
    assert_equal "ActiveStorage::Service::RetiredS3Service", storage["old"]
    assert_equal "rails_storage_proxy", storage["route"]
    assert_includes app.fetch("volumes"), "storage:/rails/storage"
  end

  test "production refuses to boot without its bucket" do
    error = assert_raises(RuntimeError) do
      EnvironmentProbe.run("production", "ActiveStorage::Blob.service.name", env: { "BUCKET_NAME" => nil })
    end

    assert_match(/missing required option :name/, error.message)
  end

  test "tests keep files in a temporary directory, and every environment serves them in proxy mode" do
    assert_equal :test, ActiveStorage::Blob.service.name
    assert_equal :rails_storage_proxy, Rails.application.config.active_storage.resolve_model_to_route
  end

  # ADR-0060 : no image variant is ever generated (the photo is cropped by the browser, verified and served as is). Neither
  # image_processing nor libvips is in the image: production warned at every boot (2026-09-29) until the processor
  # was disabled explicitly.
  test "no environment processes image variants, and production boots without asking for image_processing" do
    production = EnvironmentProbe.run("production", <<~RUBY)
      { "processor" => ActiveStorage.variant_processor.to_s, "transformer" => ActiveStorage.variant_transformer.to_s }
    RUBY

    assert_equal({ "processor" => "disabled", "transformer" => "ActiveStorage::Transformers::NullTransformer" }, production)
    assert_equal :disabled, ActiveStorage.variant_processor
    assert_equal ActiveStorage::Transformers::NullTransformer, ActiveStorage.variant_transformer
  end

  test "no code asks Active Storage for a variant or a preview" do
    calls = Rails.root.glob("app/**/*.{rb,erb}").select { it.read.match?(/\.(variant|preview|representation)\(|variable\?|representable\?/) }

    assert_empty calls.map { it.relative_path_from(Rails.root).to_s }
  end
end
