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
    node, role, before = SERVICES.values_at("node", "node-role", "avant-node")

    assert_equal [ %w[node] ] * 3, [ node, role, before ].pluck("profiles")
    assert_equal "${NODE_REPLICAS:-0}", node.dig("deploy", "replicas")
    assert_equal "${NODE_JOBS:-0}", node.dig("environment", "JOB_CONCURRENCY")
    assert_equal "${SERVED_BY:-rails}", SERVICES.dig("caddy", "environment", "SERVED_BY")
    assert_empty SERVICES.except("node", "node-role", "avant-node").select { |_, service| Array(service["depends_on"]).flatten.grep(/node/).any? }.keys
    required = [ node, role ].to_s.scan(/\$\{\w+:\?/)
    assert_empty required, "une variable de Node absente ne bloque jamais Rails"
  end

  test "Node receives its own list of variables, never Rails' .env nor its master key" do
    node, role = SERVICES.values_at("node", "node-role")

    assert_not node.key?("env_file") || role.key?("env_file") || role.key?("environment")
    assert_no_match(/MASTER_KEY|db_password|secrets:\/secrets/, node.to_s)
    assert_equal [ "node_secrets:/node-secrets:ro", "storage:/storage", "rails_assets:/rails-assets:ro", "hq:/hq:ro" ], node["volumes"]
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

  # Without the wait, every restart of the side that serves is an error page; Caddy 2.10 loses the waiting forms.
  test "Caddy makes requests wait while the side that serves restarts" do
    proxy = CADDYFILE[/^\(vers\) \{.*?^\}/m]

    assert_match(/^ +lb_try_duration 15s$/, proxy)
    assert_match(/^  grace_period 3s$/, CADDYFILE)
    assert_equal "caddy", SERVICES.dig("caddy", "image")[/\A[^:]+/]
    assert_operator Gem::Version.new(SERVICES.dig("caddy", "image")[/:(\d+\.\d+\.\d+)\z/, 1]), :>=, Gem::Version.new("2.11.4")
  end

  test "a switch restarts Rails for RAILS_JOBS only" do
    blank = SERVICES.dig("app", "environment").select { |_, value| value == "" }.keys

    assert_equal %w[CADDYFILE COMPOSE_PROFILES HQ_EXTERNAL HQ_URL HQ_VOLUME NODE_DETERMINISTIC_KEY NODE_JOBS NODE_KEY_DERIVATION_SALT NODE_PRIMARY_KEY
                    NODE_REPLICAS NODE_REVISION NODE_SECRET_KEY_BASE RAILS_REPLICAS SERVED_BY], blank.sort
  end

  # Nothing of HQ is needed to start, neither its volume nor its secret, until the deployer opens the sending.
  test "the secret of HQ is read from its own volume, by Node only and only once asked for" do
    assert_equal({ "name" => "${HQ_VOLUME:-lnclass_hq}", "external" => "${HQ_EXTERNAL:-false}" }, COMPOSE.dig("volumes", "hq"))
    assert_equal "/hq/HQ_FACTS_SECRET", SERVICES.dig("node", "environment", "HQ_FACTS_SECRET_FILE")
    assert_equal %w[node], SERVICES.select { |_, service| service["volumes"].to_a.any? { |v| v.start_with?("hq:") } }.keys
    assert_empty SERVICES.values.flat_map { |service| service["environment"].to_h.keys }.grep("HQ_FACTS_SECRET")
  end

  # Without a value: the one of the .env, that avant_node.rb compares with the keys of Rails.
  test "avant-node still receives the keys that Rails does not see" do
    keys = %w[NODE_SECRET_KEY_BASE NODE_PRIMARY_KEY NODE_DETERMINISTIC_KEY NODE_KEY_DERIVATION_SALT]

    assert_equal keys.index_with(nil), SERVICES.dig("avant-node", "environment").slice(*keys)
  end

  # A name missing here is a setting that Rails follows and Node silently ignores.
  test "every variable that config.ts reads is passed, or has a reason not to be" do
    # Another storage or environment, the image's own values (Dockerfile), and the switches that no production sets.
    # HQ_FACTS_SECRET: read from its file, never from the .env.
    absent = %w[ACTIVE_STORAGE_SERVICE DATABASE_URL HQ_FACTS_SECRET JOBS_ENABLED NODE_ENV PORT PR_ACCESS_PASSWORD PR_BASE_ENVIRONMENT STORAGE_ROOT]
    config = Rails.root.join("js/apps/lnclass/src/server/config.ts").read
    read = config.scan(/(?:"|\benv\.)([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*)\b/).flatten.uniq
    # F, FALSE and OFF are values.
    names = read.grep_v(/\ABUCKET_/) - absent - %w[F FALSE OFF]

    assert_operator names.size, :>, 20
    assert_empty names - SERVICES.dig("node", "environment").keys
  end

  test "Rails runs unless RAILS_REPLICAS says 0, and nothing that serves with Node waits for it" do
    assert_equal "${RAILS_REPLICAS:-${APP_REPLICAS:-1}}", SERVICES.dig("app", "deploy", "replicas")
    waiting = SERVICES.select { |_, service| (depends = service["depends_on"]) && (depends.is_a?(Hash) ? depends.key?("app") : depends.include?("app")) }

    assert_empty waiting.keys
  end

  test "before Node, the Rails image checks the keys, copies its files and migrates when Rails is stopped" do
    before, app = SERVICES.values_at("avant-node", "app")

    assert_equal app.values_at("image", "entrypoint"), before.values_at("image", "entrypoint")
    assert_equal %w[./bin/rails runner script/hostinger/avant_node.rb], before["command"]
    assert_equal [ "", "${RAILS_REPLICAS:-}" ], before["environment"].values_at("PREPARE_DATABASE", "RAILS_REPLICAS")
    assert_equal({ "avant-node" => { "condition" => "service_completed_successfully" } }, SERVICES.dig("node-role", "depends_on"))
    assert_equal({ "node-role" => { "condition" => "service_completed_successfully" } }, SERVICES.dig("node", "depends_on"))
    assert_includes before["volumes"], "rails_assets:/rails-assets"
    assert_equal "/rails-assets", SERVICES.dig("node", "environment", "RAILS_ASSETS_PATH")
    assert COMPOSE["volumes"].key?("rails_assets")
  end

  # Le lecteur YAML de Hostinger (Symfony) refuse ce que Docker accepte : le déploiement du 2026-12-30 a échoué en 422.
  test "Hostinger reads every file: each merge holds on its line, without anchor, and each of its keys has a value" do
    Rails.root.glob("deploy/hostinger/*.yaml").each do |file|
      file.read.lines.grep(/^\s*(- )?<<:/).each do |line|
        value = line[/<<:\s*(.*?)\s*(#.*)?$/, 1]

        assert_match(/\A(\*[\w-]+(,.*)?|\{.*\}|\[.*\])\z/, value, "#{file.basename} : #{line.strip}")
      end
      # Every inline mapping, over several lines too. The braces of a shell command do not follow « : » or « - ».
      text = file.read.gsub(/^\s*#.*|\s#\s.*/, "").gsub(/\$?\$\{[^}]*\}|"[^"\n]*"|\[[^\]\n]*\]/, "x")
      while (mapping = text[/(?<=[:-]\s)\{[^{}]*\}/])
        keys = mapping[1..-2].split(",").map(&:strip).reject(&:empty?)
        assert_empty keys.grep_v(/:(\s|\z)/), "#{file.basename} : clé sans valeur"
        text = text.sub(mapping, "x")
      end
    end
  end

  test "the switch to Node and back, in script/hostinger/deployer.py" do
    out, status = Open3.capture2e("python3", "-I", DEPLOYER_TEST)

    assert status.success?, out
  end
end
