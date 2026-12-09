require "test_helper"

# ADR-0155 §4.2, §4.3, §7 : les trois abonnés (requêtes, jobs, erreurs) n'écrivent que des clés sans donnée personnelle, et rien
# dans la requête de l'élève. La collecte est éteinte en test : chaque test l'allume le temps de son travail.
class Health::CollectionTest < ActionDispatch::IntegrationTest
  class BoomJob < ApplicationJob
    def perform = raise("échec de la tâche 4242 pour 0612345678")
  end

  class ErrorSpy
    attr_reader :reports

    def initialize = @reports = []

    def report(error, handled:, severity:, context:, source: nil) = @reports << [ error, handled, source ]
  end

  setup do
    Rails.configuration.x.health.enabled = true
    @collector = Health::Collector.instance
    @level = create_level(name: "Terminale")
    @course = create_course(level: @level, material: create_material(name: "Mathématiques"), name: "Dérivées")
    create_essential(course: @course, sheet: { "remember" => "Dans cette leçon, on révise une notion." })
    sign_in_as create_student_for(@course)
    @collector.drain # la connexion elle-même est mesurée : on repart de zéro
  end

  teardown do
    Rails.configuration.x.health.enabled = false
    @collector.drain
  end

  def instrument(controller:, action:, **payload)
    ActiveSupport::Notifications.instrument("process_action.action_controller", controller:, action:, **payload) { }
  end

  test "a request writes the key controller#action and nothing of its address, whatever the query string" do
    get course_fiche_path(@course.slug, from: "revision_sheets", q: "secret-0612345678")
    get student_revision_sheets_path(q: "0612345678", page: 3)

    rows = @collector.drain

    assert_equal [ "catalog/courses#fiche", "catalog/revision_sheets#index" ], rows.map(&:key).sort
    assert_equal [ "request" ], rows.map(&:kind).uniq
    rows.each do |row|
      assert_match(%r{\A[a-z_]+(/[a-z_]+)*#[a-z_]+\z}, row.key)
      assert_no_match(/[?=\d]|#{Regexp.escape(@course.slug)}|secret/, row.key)
      assert_equal [ 1, 0 ], [ row.count, row.failures ]
    end
  end

  test "the request of the student runs no SQL on health_samples: the write waits for the flush" do
    assert_no_queries_match(/health_samples/) { get student_revision_sheets_path(q: "x") }

    assert_equal 1, @collector.drain.size
    assert_equal 0, Orm::HealthSample.count
  end

  test "a response of 500 or more is a failure; a 404, even raised as an exception, is not" do
    instrument(controller: "Catalog::CoursesController", action: "show", status: 503, path: "/courses/secret?q=1", params: { "q" => "1" })
    # Rails range le statut de l'exception dans le payload : un RecordNotFound non attrapé est un 404, pas une panne.
    instrument(controller: "Catalog::CoursesController", action: "show", status: 404, exception: [ "ActiveRecord::RecordNotFound", "x" ])
    instrument(controller: "Catalog::CoursesController", action: "show", status: 500, exception: [ "RuntimeError", "boom 42" ])
    instrument(controller: "Catalog::CoursesController", action: "show", status: 200)

    row = @collector.drain.sole

    assert_equal [ "catalog/courses#show", 4, 2 ], [ row.key, row.count, row.failures ]
  end

  test "a collector that fails to answer never breaks the request, a job or an error report: the failure is reported" do
    spy = ErrorSpy.new
    Rails.error.subscribe(spy)
    log = capture_log do
      stub_method(Health::Collector, :instance, -> { raise "collecteur indisponible" }) do
        get student_revision_sheets_path
        assert_response :success
        assert_nothing_raised { Health::PurgeSamplesJob.perform_now }
      end
    end

    assert_includes log, "[Health] error counter failed: RuntimeError"

    assert_includes spy.reports.map { |error, handled, source| [ error.message, handled, source ] }, [ "collecteur indisponible", true, "health.subscriber" ]
  ensure
    Rails.error.unsubscribe(spy)
  end

  test "the health check, Mission Control and Active Storage are not measured" do
    instrument(controller: "Rails::HealthController", action: "show", status: 200)
    instrument(controller: "MissionControl::Jobs::JobsController", action: "index", status: 200)
    instrument(controller: "ActiveStorage::Blobs::RedirectController", action: "show", status: 302)

    assert_empty @collector.drain
  end

  test "a job counts its class, its duration and its failure, never its arguments or its message" do
    Health::PurgeSamplesJob.perform_now
    assert_raises(RuntimeError) { BoomJob.perform_now }

    rows = @collector.drain.sort_by(&:key)

    assert_equal [ "Health::CollectionTest::BoomJob", "Health::PurgeSamplesJob" ], rows.map(&:key)
    assert_equal [ "job" ], rows.map(&:kind).uniq
    assert_equal [ [ 1, 1 ], [ 1, 0 ] ], rows.map { [ it.count, it.failures ] }
  end

  test "an error whose message holds numbers writes its class and its source only" do
    Rails.error.report(RuntimeError.new("élève 0612345678, ligne 4242, jeton 99"), handled: false, context: { user_id: 4242 }, source: "application.action_dispatch")
    Rails.error.report(ArgumentError.new("deuxième 17"), handled: true)

    rows = @collector.drain.sort_by(&:key)

    assert_equal [ "ArgumentError@application", "RuntimeError@application.action_dispatch" ], rows.map(&:key)
    assert_equal [ [ "error", 1, 0 ], [ "error", 1, 1 ] ], rows.map { [ it.kind, it.count, it.failures ] }
    assert_no_match(/\d/, rows.map(&:key).join)
  end

  test "switched off, as in test and in a PR environment, nothing is measured" do
    Rails.configuration.x.health.enabled = false
    get student_revision_sheets_path
    Health::PurgeSamplesJob.perform_now
    Rails.error.report(RuntimeError.new("x"), handled: true)

    assert_empty @collector.drain
  end
end
