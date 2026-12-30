require "test_helper"
require "open3"
require "yaml"

# The rehearsal on a copy of the real base (deploy/hostinger/repetition.yaml): it is deleted with its volumes, so it must
# own nothing of the production, reach nothing of it but its backups, and reach nobody outside.
class HostingerRepetitionTest < ActiveSupport::TestCase
  FILE = Rails.root.join("deploy/hostinger/repetition.yaml")
  COMPOSE = YAML.load_file(FILE, aliases: true)
  SERVICES = COMPOSE.fetch("services")
  PRODUCTION = YAML.load_file(Rails.root.join("deploy/hostinger/compose.yaml"), aliases: true)
  REHEARSAL_TEST = Rails.root.join("test/script/hostinger/repetition_test.py").to_s
  MEGABYTES = { "m" => 1, "g" => 1024 }.freeze

  test "deleting the project with its volumes deletes nothing of the production" do
    assert_equal "lnclass-repetition", COMPOSE["name"]
    assert_not_equal PRODUCTION["name"], COMPOSE["name"]
    assert_equal({ "backups" => { "external" => true, "name" => "lnclass_backups" } }, COMPOSE["volumes"])
    assert_equal({ "default" => { "internal" => true } }, COMPOSE["networks"])
    assert_empty SERVICES.select { |_, service| service.key?("container_name") || service.key?("networks") }.keys
  end

  test "the backups, read only, are all it borrows from the server" do
    assert_equal({ "restore" => [ "backups:/backups:ro" ] }, SERVICES.filter_map { |name, service| [ name, service["volumes"] ] if service["volumes"] }.to_h)
    assert_no_match(/docker\.sock|db_password|lnclass_(pgdata|storage|secrets|web)/, FILE.read)
    open = %w[ports expose privileged devices network_mode pid ipc env_file secrets configs build extra_hosts volumes_from]
    assert_empty SERVICES.flat_map { |_, service| service.keys & open }
  end

  # The image declares it: without a tmpfs there, the copy would be written on the disk of the server.
  test "the copy stays in memory" do
    SERVICES.select { |_, service| service["image"].start_with?("postgres:") }.each do |name, service|
      assert service["tmpfs"].any? { |mount| mount.match?(%r{\A/var/lib/postgresql:size=\d+m\z}) }, name
    end
  end

  test "it asks for as much free memory as it may take, and gives way first" do
    limits = SERVICES.values.sum { |service| service["mem_limit"].then { |limit| limit.to_i * MEGABYTES.fetch(limit[-1]) } }
    threshold = SERVICES.dig("restore", "command").join[/-ge (\d+) \]/, 1].to_i

    assert_operator threshold, :>=, limits
    SERVICES.each do |name, service|
      assert_equal service["mem_limit"], service["memswap_limit"], name
      assert_equal [ "no", 1000, [ "ALL" ] ], service.values_at("restart", "oom_score_adj", "cap_drop"), name
    end
  end

  test "only the runner writes to the log, which is public" do
    SERVICES.except("runner").each { |name, service| assert_includes service["command"].join, ">/dev/null 2>&1", name }
  end

  test "Rails is the image already on the server, without jobs; the password of the real base is never asked for" do
    app = SERVICES.fetch("app")

    assert_equal [ "lnclass-app:${APP_REVISION:?APP_REVISION manquant}", "never" ], app.values_at("image", "pull_policy")
    assert_equal [ "off", "postgres://lnclass@db:5432/repetition" ], app["environment"].values_at("RAILS_JOBS", "DATABASE_URL")
    assert_equal %w[APP_REVISION NODE_DETERMINISTIC_KEY NODE_KEY_DERIVATION_SALT NODE_PRIMARY_KEY NODE_REVISION
                    NODE_SECRET_KEY_BASE RAILS_MASTER_KEY SCHOOL_SPACE_ENABLED TEACHER_ANNOUNCEMENTS_ENABLED],
                 FILE.read.scan(/(?<!\$)\$\{(\w+)/).flatten.uniq.sort
  end

  test "the sending, the reading and the deletion, in script/hostinger/repetition.py" do
    out, status = Open3.capture2e("python3", "-I", REHEARSAL_TEST)

    assert status.success?, out
  end
end
