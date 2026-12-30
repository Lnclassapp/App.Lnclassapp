require "test_helper"
require "open3"
require "yaml"

# The TypeScript application beside Rails in production (deploy/hostinger/compose.yaml): absent until the owner asks for it.
class HostingerNodeTest < ActiveSupport::TestCase
  COMPOSE = YAML.load_file(Rails.root.join("deploy/hostinger/compose.yaml"), aliases: true)
  SERVICES = COMPOSE.fetch("services")
  CADDYFILE = Rails.root.join("deploy/hostinger/Caddyfile").read
  DOCKERFILE = Rails.root.join("js/apps/lnclass/Dockerfile").read
  DEPLOYER_TEST = Rails.root.join("test/script/hostinger/deployer_test.py").to_s

  test "without a setting, no Node service, Rails serves and nothing of it is required" do
    node, role = SERVICES.values_at("node", "node-role")

    assert_equal [ %w[node], %w[node] ], [ node["profiles"], role["profiles"] ]
    assert_equal "${NODE_REPLICAS:-0}", node.dig("deploy", "replicas")
    assert_equal "${NODE_JOBS:-0}", node.dig("environment", "JOB_CONCURRENCY")
    assert_equal "${SERVED_BY:-rails}", SERVICES.dig("caddy", "environment", "SERVED_BY")
    assert_empty SERVICES.except("node", "node-role").select { |_, service| Array(service["depends_on"]).flatten.grep(/node/).any? }.keys
    required = [ node, role ].to_s.scan(/\$\{\w+:\?/)
    assert_empty required, "une variable de Node absente ne bloque jamais Rails"
  end

  test "Node receives its own list of variables, never Rails' .env nor its master key" do
    node, role = SERVICES.values_at("node", "node-role")

    assert_not node.key?("env_file") || role.key?("env_file") || role.key?("environment")
    assert_no_match(/MASTER_KEY|db_password|secrets:\/secrets/, node.to_s)
    assert_equal [ "node_secrets:/node-secrets:ro", "storage:/storage" ], node["volumes"]
    assert_match %r{postgresql://lnclass_js:}, DOCKERFILE
    assert_no_match(/^(ARG|ENV) .*(KEY|SECRET|TOKEN|PASSWORD)/, DOCKERFILE)
  end

  test "Node is bounded, reads only, and its health is /up" do
    node = SERVICES.fetch("node")

    assert_equal [ "768m", true, [ "ALL" ] ], node.values_at("mem_limit", "read_only", "cap_drop")
    assert_match %r{HEALTHCHECK.*\n.*127\.0\.0\.1:8080/up}, DOCKERFILE
    assert_match(/^USER 1000:1000$/, DOCKERFILE)
    assert_match(/^ARG NODE_VERSION=#{Regexp.escape(Rails.root.join("js/.node-version").read.strip)}$/, DOCKERFILE)
  end

  test "Caddy sends the production to the side that serves, and the test sites where they were" do
    assert_equal %w[prod-{$SERVED_BY}:8080 staging-app:8080 develop-app:8080].sort, CADDYFILE.scan(/import vers (\S+)/).flatten.sort
    assert_includes SERVICES.dig("app", "networks", "default", "aliases"), "prod-rails"
    assert_equal %w[prod-node], SERVICES.dig("node", "networks", "default", "aliases")
  end

  test "a switch restarts Rails for RAILS_JOBS only" do
    blank = SERVICES.dig("app", "environment").select { |_, value| value == "" }.keys

    assert_equal %w[CADDYFILE COMPOSE_PROFILES NODE_JOBS NODE_REPLICAS NODE_REVISION SERVED_BY], blank.sort
  end

  test "the switch to Node and back, in script/hostinger/deployer.py" do
    out, status = Open3.capture2e("python3", "-I", DEPLOYER_TEST)

    assert status.success?, out
  end
end
