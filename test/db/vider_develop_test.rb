require "test_helper"
require "rake"

# Chantier jeux-de-donnees-retires : la base de Develop vidée une seule fois, sur Develop seulement.
# Ce test part avec db/seeds/vider_develop.rb une fois Develop vidée.
class ViderDevelopTest < ActiveSupport::TestCase
  SCRIPT = Rails.root.join("db/seeds/vider_develop.rb").to_s

  setup do
    @previous_contact = ENV["TEAM_BOOTSTRAP_CONTACT"]
    ENV["TEAM_BOOTSTRAP_CONTACT"] = "0700000042"
    @team = create_team_member
    @exercise = create_exercise
    @classroom = create_classroom
    @student = create_student(classroom: @classroom, joined_via: "code")
    @teacher = create_teacher(classrooms: [ @classroom ])
    @direction = create_school_admin(school: @classroom.school)
    @assignment = create_assignment(classroom: @classroom, assignable: @exercise, by: @teacher)
  end

  teardown { ENV["TEAM_BOOTSTRAP_CONTACT"] = @previous_contact }

  def empty = capture_io { load SCRIPT, true }.first

  # db/seeds.rb, sans le chargement des leçons, qui n'est pas en cause ici.
  def seed
    Rails.application.load_tasks unless Rake::Task.task_defined?("contenus:charger")
    stub_method(Rake::Task["contenus:charger"], :invoke, ->(*) { }) { capture_io { load Rails.root.join("db/seeds.rb").to_s, true }.first }
  end

  def with_environment(name, **others)
    variables = { "RAILWAY_ENVIRONMENT_NAME" => name, "PR_BASE_ENVIRONMENT" => nil }.merge(others.transform_keys(&:to_s))
    previous = ENV.to_h.slice(*variables.keys)
    ENV.update(variables)
    Rails.application.reload_routes_unless_loaded
    Rails.env = "production"
    yield
  ensure
    Rails.env = "test"
    variables.each_key { |key| ENV[key] = previous[key] }
  end

  def assert_untouched
    assert_equal 3, Orm::User.where(id: [ @student, @teacher, @direction ]).count
    assert Orm::ClassroomAssignment.exists?(@assignment.id)
  end

  test "everything is gone: accounts, team, schools, activity, lessons and referential" do
    create_attempt(session: create_exercise_session(student: @student, exercise: @exercise, status: "completed", classroom_assignment_id: @assignment.id))
    create_message(author: @team, school: @classroom.school)

    assert_match(/\[vider\] Develop vidée : \d+ tables, \d+ comptes effacés/, empty)

    connection = Orm::User.connection
    filled = connection.tables.select { connection.select_value("SELECT EXISTS (SELECT 1 FROM #{it})") }
    assert_equal %w[ar_internal_metadata schema_migrations], filled.sort.reject { it.start_with?("solid_queue_", "solid_cable_") }
  end

  test "a later deployment erases nothing: the accounts created since stay" do
    empty
    newcomer = create_student(classroom: create_classroom)

    assert_includes empty, "déjà vidée"

    assert Orm::User.exists?(newcomer.id)
  end

  test "without a well written bootstrap contact, nothing is erased: nobody could enter any more" do
    [ nil, "", "+225 0700000042", "07 00 00 00 42" ].each do |contact|
      ENV["TEAM_BOOTSTRAP_CONTACT"] = contact

      assert_includes empty, "TEAM_BOOTSTRAP_CONTACT est absente ou mal écrite"
    end
    assert_untouched
  end

  test "a failure stops everything: nothing is erased, no mark is left, it is logged and printed" do
    logged = []

    output = stub_method(Rails.logger, :error, ->(message) { logged << message }) do
      stub_method(Date, :current, ->(*) { raise "boom" }) { empty }
    end

    assert_includes output, "[vider] Develop non vidée, rien n'a changé : RuntimeError : boom"
    assert_equal 1, logged.size
    assert_untouched
    assert_nil Orm::User.connection_pool.internal_metadata["develop_videe"]
  end

  test "it refuses production, Staging, a PR environment and an environment without a name" do
    [ [ "production", {} ], [ "Staging", {} ], [ nil, {} ], [ "lnclass-pr-9", { PR_BASE_ENVIRONMENT: "Develop" } ] ].each do |name, others|
      with_environment(name, **others) do
        assert_match "réservé à Develop", assert_raises(RuntimeError) { empty }.message
        seed
      end
    end
    assert_untouched
  end

  test "the seed of Develop plays it, then prints the invitation of the first team member" do
    output = with_environment("Develop") { seed }

    assert_includes output, "[vider] Develop vidée"
    assert_match %r{/invitations/\w+}, output
    assert_equal [ 0, "0700000042" ], [ Orm::User.count, Orm::Invitation.sole.contact ]
  end
end
