require "test_helper"
require "rake"

# ADR-0034: the seeds fill development and test with the referential, the DRENA and a few schools; production
# only gets the bootstrap invitation of the first team member.
class SeedsTest < ActiveSupport::TestCase
  TABLES = [ Orm::Drena, Orm::School, Orm::Classroom, Orm::Level, Orm::Series, Orm::LevelSeries, Orm::ClassroomPlanEntry,
             Orm::Material, Orm::User, Orm::Invitation ].freeze

  def counts = TABLES.to_h { [ it.name, it.count ] }

  # Wrapped: SEEDS is defined in an anonymous module, not once per run at the top level.
  def run_seeds
    capture_io { load Rails.root.join("db/seeds.rb").to_s, true }.first
  end

  # Rails 8 draws the routes on first use: drawn while Rails.env says production, they would lose /design for every
  # later test of the same process (config/routes.rb). They are drawn before the switch.
  def as_production
    Rails.application.reload_routes_unless_loaded
    Rails.env = "production"
    yield
  ensure
    Rails.env = "test"
  end

  def as_development
    Rails.application.reload_routes_unless_loaded
    Rails.env = "development"
    yield
  ensure
    Rails.env = "test"
  end

  def with_bootstrap_contact(contact)
    previous = ENV["TEAM_BOOTSTRAP_CONTACT"]
    ENV["TEAM_BOOTSTRAP_CONTACT"] = contact
    yield
  ensure
    ENV["TEAM_BOOTSTRAP_CONTACT"] = previous
  end

  test "in test, the referential, the 41 DRENA and four schools with their generated classrooms" do
    run_seeds

    assert_equal 41, Orm::Drena.count
    assert_equal %w[6eme 5eme 4eme 3eme 2nde 1ere tle], Orm::Level.order(:position).pluck(:slug)
    assert_equal 10, Orm::LevelSeries.count
    assert_equal 28, Orm::ClassroomPlanEntry.count
    assert_equal %w[literature literature literature science science science], Orm::Material.order(:category).pluck(:category)
    assert_not Orm::Material.exists?(name: "Anglais"), "Lnclass ne propose pas l'Anglais (ADR-0034, amendement du 2026-10-03)"
    assert_equal({ "Lycée Moderne de Treichville" => 77, "Lycée privé Les Lauriers" => 38, "Lycée mixte La Réussite" => 38,
                   "Collège Moderne de Marcory" => 28 },
                 Orm::School.joins(:classrooms).group(:name).count)
    assert_equal "drena-abidjan-2", Orm::School.first.drena.slug
    assert_equal 0, Orm::User.count
  end

  test "two runs give the same counts" do
    run_seeds
    first = counts

    run_seeds

    assert_equal first, counts
  end

  test "production gets neither DRENA, nor school, nor referential" do
    before = counts

    as_production { run_seeds }

    assert_equal before, counts
  end

  test "the production seed runs the lesson loading task, which says it has nothing to load without an environment name" do
    previous = ENV.delete("RAILWAY_ENVIRONMENT_NAME")

    output = as_production { run_seeds }

    assert_includes output, "[contenus] environnement sans chargement automatique"
  ensure
    ENV["RAILWAY_ENVIRONMENT_NAME"] = previous if previous
  end

  test "named Develop on a new database, the production seed loads nothing for lack of a team member" do
    previous = ENV["RAILWAY_ENVIRONMENT_NAME"]
    ENV["RAILWAY_ENVIRONMENT_NAME"] = "Develop"

    output = as_production { run_seeds }

    assert_includes output, "[contenus] aucun membre d'équipe actif"
    assert_equal 0, Orm::Course.count
  ensure
    ENV["RAILWAY_ENVIRONMENT_NAME"] = previous
  end

  test "the contenus seed never fails the pre-deploy: an error of the task is logged and printed" do
    Rails.application.load_tasks unless Rake::Task.task_defined?("contenus:charger")
    logged = []

    output = stub_method(Rails.logger, :error, ->(message) { logged << message }) do
      stub_method(Rake::Task["contenus:charger"], :invoke, ->(*) { raise "boom" }) { as_production { run_seeds } }
    end

    assert_includes output, "[contenus] chargement automatique impossible : RuntimeError : boom"
    assert_equal [ "[contenus] chargement automatique impossible : RuntimeError : boom" ], logged
  end

  test "development and test do not load lessons: the contenus seed is for production and Develop" do
    assert_no_match "[contenus]", run_seeds
    assert_match(/"contenus" => %w\[production develop\]/, Rails.root.join("db/seeds.rb").read)
  end

  test "the development and test files refuse to run in production" do
    as_production do
      %w[catalog school development].each do |name|
        error = assert_raises(RuntimeError) { load Rails.root.join("db/seeds/#{name}.rb").to_s, true }
        assert_match "db/seeds/#{name}.rb est réservé", error.message
      end
    end
  end

  # The tests of the standard set play once a week (jeux-de-donnees.yml): its refusal of production stays here, in every run.
  test "the standard set refuses production, under its name or without one, and any environment it does not know" do
    before = counts
    previous = ENV["RAILWAY_ENVIRONMENT_NAME"]

    [ nil, "production", "Staging", "Demo", "preview" ].each do |railway|
      ENV["RAILWAY_ENVIRONMENT_NAME"] = railway
      as_production do
        %w[standard standard/abonnements standard/activite standard/pilotage].each do |name|
          error = assert_raises(RuntimeError, "#{name} #{railway.inspect}") { load Rails.root.join("db/seeds/#{name}.rb").to_s, true }
          assert_match "db/seeds/#{name}.rb est réservé", error.message
        end
      end
    end
    assert_equal before, counts
  ensure
    ENV["RAILWAY_ENVIRONMENT_NAME"] = previous
  end

  # ADR-0108, amended on 2026-12-23: a former PR environment is a production like another for the seeds, no fictitious account.
  test "an environment that carries the PR variables receives no data set, and every file of the sets refuses it" do
    before = counts
    variables = { "PR_BASE_ENVIRONMENT" => "Develop", "RAILWAY_ENVIRONMENT_NAME" => "lnclass-pr-276" }
    previous = ENV.values_at(*variables.keys)
    ENV.update(variables)

    as_production do
      run_seeds
      %w[catalog school development standard standard/abonnements standard/activite standard/pilotage
         demo/trois_etablissements demo/lecons_completes].each do |name|
        error = assert_raises(RuntimeError, name) { load Rails.root.join("db/seeds/#{name}.rb").to_s, true }
        assert_match "db/seeds/#{name}.rb est réservé", error.message
      end
    end
    assert_equal before, counts
  ensure
    variables.keys.zip(previous) { |key, value| ENV[key] = value }
  end

  test "the development accounts are never seeded in test" do
    error = assert_raises(RuntimeError) { load Rails.root.join("db/seeds/development.rb").to_s, true }

    assert_match "réservé au développement", error.message
  end

  # UDR-0017: a statement is typed in a text area and shown escaped, with its line breaks (_question_card); only the
  # content of a course is rich text. Played in the transaction of the test, after the test seeds.
  test "in development, the demo statements are plain text and the course content rich text" do
    run_seeds
    as_development { capture_io { load Rails.root.join("db/seeds/development.rb").to_s, true } }

    assert_equal [ "La membrane plasmique délimite la cellule.", "Quel est son rôle principal ?" ],
                 Orm::Question.order(:position).pluck(:content)
    assert_includes Orm::Course.find_by!(name: "La cellule").content.body.to_html, "<p>La cellule est l'unité de base du vivant"
  end

  test "without a team account, the bootstrap contact receives one admin invitation, whose link is printed" do
    output = with_bootstrap_contact("0700000042") { as_production { run_seeds } }

    invitation = Orm::Invitation.sole
    token = output[%r{/invitations/(\w+)}, 1]
    assert_equal [ "team", "0700000042", "admin", nil ], invitation.values_at(:kind, :contact, :team_role, :invited_by_id)
    assert_equal secret_digest(token), invitation.token_digest
    assert_in_delta 72.hours.from_now, invitation.expires_at, 5
  end

  # The link lives only in the pre-deploy logs, which Railway may cut when the container stops: a later run revokes the
  # open invitation and prints a new link, so a lost link never locks the platform out.
  test "a later run revokes the open bootstrap invitation and prints a new link" do
    first = with_bootstrap_contact("0700000042") { as_production { run_seeds } }[%r{/invitations/(\w+)}, 1]

    again = with_bootstrap_contact("0700000042") { as_production { run_seeds } }[%r{/invitations/(\w+)}, 1]

    assert_not_equal first, again
    assert_equal [ secret_digest(again) ], Orm::Invitation.where(revoked_at: nil).pluck(:token_digest)
    assert_equal 2, Orm::Invitation.count
  end

  test "an expired bootstrap invitation is revoked and replaced" do
    expired = create_invitation(kind: "team", contact: "0700000042", team_role: "admin", expires_at: 1.hour.ago)

    output = with_bootstrap_contact("0700000042") { run_seeds }

    assert_not_nil expired.reload.revoked_at
    assert_equal 2, Orm::Invitation.count
    assert_match "/invitations/", output
  end

  test "no bootstrap invitation once a team account exists, or without a contact" do
    with_bootstrap_contact(nil) { run_seeds }
    assert_equal 0, Orm::Invitation.count

    create_team_member(second_factor: false)
    with_bootstrap_contact("0700000042") { run_seeds }
    assert_equal 0, Orm::Invitation.count
  end
end
