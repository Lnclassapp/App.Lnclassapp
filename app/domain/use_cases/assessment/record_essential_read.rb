# 🧠 DOMAINE · UseCases::Assessment::RecordEssentialRead
# Rôle : retient la fiche ouverte par un élève (Commencer / Reprendre / Revoir) ; personne d'autre ; une panne du stockage ne lève pas
# ADR  : 0026, 0028, 0036, 0090 (§4.1), journal-evenements-analytics (lesson_read, active_day)
module UseCases
  module Assessment
    class RecordEssentialRead
      # policy : Policies::Catalog::ReadPublishedPolicy, la règle de lecture de la fiche (rejouée ici, ADR-0028).
      # reporter : répond à report(error, handled: true, context:) (Rails.error, injecté par le contrôleur).
      # recoverable : la ou les classes d'erreur du stockage avalées (ActiveRecord::ActiveRecordError, nommée par la
      # delivery : le domaine ne connaît pas ActiveRecord). Toute autre erreur est un bogue et remonte.
      # event_log : Ports::Analytics::EventLogPort, facultatif.
      def initialize(reads:, policy:, reporter:, recoverable:, clock:, event_log: nil)
        @reads = reads
        @policy = policy
        @reporter = reporter
        @recoverable = Array(recoverable)
        @clock = clock
        @event_log = event_log
      end

      # essential : tout objet qui répond à id et readable_chain_published? (Entities::Catalog::Essential).
      # → Result(true : lecture retenue | false : acteur autre qu'un élève, ou panne signalée) | :not_found | :forbidden
      def call(actor:, essential:)
        allowed = @policy.call(actor:, content: essential)
        return allowed if allowed.failure?
        return Shared::Result.success(false) unless actor.student?

        now = @clock.now
        recorded = @reads.record(student_id: actor.user_id, essential_id: essential.id, at: now)
        log_read(actor, essential, now) if recorded
        Shared::Result.success(recorded)
      rescue *@recoverable => error
        # La fiche s'affiche quand même (ADR-0090 §4.1) : la panne est signalée, la lecture n'est pas retenue.
        @reporter.report(error, handled: true, context: { essential_id: essential.id, student_id: actor.user_id })
        Shared::Result.success(false)
      end

      private

      # lesson_read : première lecture seulement (clé read:<élève>:<notion>) ; active_day : un par jour d'Abidjan (clé active:<élève>:<jour>).
      def log_read(actor, essential, now)
        return unless @event_log

        properties = essential.respond_to?(:course_id) ? { course_id: essential.course_id } : {}
        @event_log.record(event: Entities::Analytics::Event.new(name: "lesson_read", user_id: actor.user_id, role: "student", school_id: actor.school_id,
                                                              occurred_at: now, dedup_key: "read:#{actor.user_id}:#{essential.id}", properties:))
        @event_log.record(event: Entities::Analytics::Event.active_day(user_id: actor.user_id, role: "student", school_id: actor.school_id, at: now))
      end
    end
  end
end
