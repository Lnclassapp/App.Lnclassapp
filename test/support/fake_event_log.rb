# Journal d'événements en mémoire pour les tests du domaine : garde les événements, ignore un doublon (name, dedup_key) comme
# le repository. `fail_next!` simule un échec d'écriture (record rend false, rien n'est gardé).
class FakeEventLog
  include Ports::Analytics::EventLogPort

  attr_reader :events

  def initialize
    @events = []
    @failing = false
  end

  def fail_next! = @failing = true

  def record(event:)
    if @failing
      @failing = false
      return false
    end
    write(event)
    true
  end

  def record_many(events:) = events.count { write(it) }

  def named(name) = @events.select { it.name == name }

  private

  def write(event)
    return false if event.dedup_key && @events.any? { it.name == event.name && it.dedup_key == event.dedup_key }

    @events << event
    true
  end
end
