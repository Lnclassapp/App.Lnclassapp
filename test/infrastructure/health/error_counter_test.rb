require "test_helper"

# ADR-0155 §4.2, §6 : un signalement n'écrit que la classe de l'erreur et sa source ; jamais son message, son contexte ni sa trace.
class Health::ErrorCounterTest < ActiveSupport::TestCase
  setup { @collector = Health::Collector.new(store: nil) }

  def counter = Health::ErrorCounter.new(collector: @collector)

  test "a report counts the class and the source of the error, nothing of its message or context" do
    counter.report(RuntimeError.new("élève 0612345678 introuvable (id 4242)"), handled: true, severity: :warning,
                                                                              context: { user_id: 4242, path: "/eleve/fiches/abc?q=1" }, source: "application.action_dispatch")

    row = @collector.drain.sole

    assert_equal [ "error", "RuntimeError@application.action_dispatch", 1, 0 ], [ row.kind, row.key, row.count, row.failures ]
    assert_no_match(/\d/, row.key)
  end

  test "an error that was not handled is a failure" do
    counter.report(ArgumentError.new("x"), handled: false, severity: :error, context: {}, source: "application.active_job")

    assert_equal [ "ArgumentError@application.active_job", 1 ], @collector.drain.sole.then { [ it.key, it.failures ] }
  end

  test "an anonymous error class and a missing source still make a key" do
    counter.report(Class.new(StandardError).new("x"), handled: true, severity: :warning, context: {})

    assert_equal "anonymous@", @collector.drain.sole.key
  end

  test "the collector of the process is the default" do
    assert_same Health::Collector.instance, Health::ErrorCounter.new.instance_variable_get(:@collector)
  end
end
