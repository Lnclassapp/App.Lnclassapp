require "test_helper"
load Rails.root.join("script/ci/contexte").to_s unless defined?(Contexte)

# Décision du porteur du 2026-12-30 : les tests Rails pour le code Rails, les tests TypeScript pour le code TypeScript.
class CiContexteTest < ActiveSupport::TestCase
  RAILS = { "rails" => true, "js" => false, "docs" => false }.freeze
  JS = { "rails" => false, "js" => true, "docs" => false }.freeze
  BOTH = { "rails" => true, "js" => true, "docs" => false }.freeze

  {
    "app/models/a.rb" => RAILS, "config/routes.rb" => RAILS, "test/guards/a_test.rb" => RAILS, "config/ci.rb" => RAILS,
    "js/apps/web/a.ts" => JS, "js/README.md" => JS, "deploy/hostinger/compose.yaml" => JS,
    ".github/workflows/deploiement.yml" => JS, ".github/workflows/essai-js.yml" => JS, "script/hostinger/deployer.py" => JS,
    "db/schema.rb" => BOTH, "db/migrate/1_a.rb" => BOTH, "Gemfile.lock" => BOTH, "Dockerfile" => BOTH, "public/a.png" => BOTH,
    "bin/docker-entrypoint" => BOTH, ".github/workflows/ci.yml" => BOTH, ".github/workflows/pr.yml" => BOTH,
    "script/ci/contexte" => BOTH, "script/ci/contextes.yml" => BOTH
  }.each do |path, expected|
    test "#{path} replays the suites of its own code" do
      assert_equal expected, Contexte.answers([ path ])
    end
  end

  test "a file no list knows is Rails" do
    assert_equal RAILS, Contexte.answers([ "dossier-inconnu/a.xyz" ])
  end

  test "documentation alone replays no suite, the lessons version is Rails" do
    assert_equal({ "rails" => false, "js" => false, "docs" => true }, Contexte.answers([ "docs/guide/a.md" ]))
    assert Contexte.answers([ "docs/contenus/VERSION" ])["rails"]
  end

  test "one file of each side replays both suites" do
    assert_equal BOTH, Contexte.answers([ "js/a.ts", "app/models/a.rb" ])
  end

  test "a change git cannot tell replays everything" do
    [ nil, [] ].each { |changed| assert_equal [ true ], Contexte.answers(changed).values.uniq }
  end

  # An entry that names nothing any more would spare the Rails tests, or skip the TypeScript ones, for a wrong reason.
  test "every entry of the lists names a file of the repository" do
    lists = YAML.safe_load_file(Contexte::LISTS)
    assert_equal %w[hors_rails sauf typescript], lists.keys.sort

    lists.values.flatten.each { |path| assert Rails.root.join(path).exist?, path }
  end

  test "outside the lists' folders, nothing Rails loads is left out of its tests" do
    outside = YAML.safe_load_file(Contexte::LISTS).fetch("hors_rails")

    assert_empty outside.grep(%r{\A(app|bin|config|db|lib|vendor|public|test/(?!script/hostinger/)|script/ci)}), "du code Rails sans ses tests"
  end
end
