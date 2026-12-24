# 🧠 DOMAINE · UseCases::Assessment::CloseExerciseSession
# Rôle : seul point qui termine une session : score recalculé des tentatives, badge monté, lacune ouverte ou résolue
# ADR  : 0026, 0033, 0043, 0054, 0112, 0113 (§4.2 : un exercice de toute la leçon n'ouvre ni ne lève aucune lacune), 0115 (score en points), médailles-lues-a-la-cloture, journal-evenements-analytics (exercise_completed, active_day), 0120-questions-a-plusieurs-cases-et-indice (§6 : score en fractions de points)
module UseCases
  module Assessment
    class CloseExerciseSession
      # badge_level : médaille enregistrée par cette session (Grading.medal_earned?, nil pour une copie vide ou presque vide) ; earned_now : le badge de l'élève vient de monter.
      Row = Data.define(:score_percent, :badge_level, :earned_now)

      # push_pass : PushPassPort, demandé quand la médaille de l'élève monte : elle part tout de suite (ADR-0147, amendement II).
      # event_log : Ports::Analytics::EventLogPort, facultatif ; memberships : donne la classe de l'événement (facultatif).
      def initialize(sessions:, exercises:, badges:, gaps:, policy:, transaction:, clock:, push_pass:, event_log: nil, memberships: nil)
        @sessions = sessions
        @exercises = exercises
        @badges = badges
        @gaps = gaps
        @policy = policy
        @transaction = transaction
        @clock = clock
        @push_pass = push_pass
        @event_log = event_log
        @memberships = memberships
      end

      # Appelé par SubmitExerciseCopy, dans sa transaction.
      # session : Entities::Assessment::ExerciseSession ouverte ; essential_id : notion de son exercice, nil pour toute la leçon.
      # → Result(Row) | :forbidden
      def call(actor:, session:, essential_id:)
        allowed = @policy.call(actor:, session:)
        return allowed if allowed.failure?

        row = @transaction.call { close(actor, session, essential_id, @clock.now) }
        @push_pass.request if row.earned_now
        Shared::Result.success(row)
      end

      private

      def close(actor, session, essential_id, now)
        questions = @exercises.find(id: session.exercise_id).questions
        attempts = @sessions.attempts(session_id: session.id)
        score_percent = Entities::Assessment::Grading.points_percent(graded(questions, attempts))
        @sessions.complete(id: session.id, score_percent:, at: now)
        answered = answered_count(questions, attempts)
        earned = Entities::Assessment::Grading.medal_earned?(score_percent, answered:, question_count: questions.size)
        badge_level = Entities::Assessment::Grading.session_medal(score_percent, earned:)
        earned_now = award(session, badge_level, now)
        settle_gap(session, essential_id, score_percent, now, treated: answered.positive?)
        log_completion(actor, session, score_percent, badge_level, now)
        Row.new(score_percent:, badge_level:, earned_now:)
      end

      # exercise_completed (clé done:<séance>) puis active_day du jour d'Abidjan. Durée = fin − premier démarrage de la séance (une séance
      # reprise compte son temps total, pause comprise). Le journal ne fait jamais échouer la clôture (le repository rend false).
      def log_completion(actor, session, score_percent, badge_level, now)
        return unless @event_log

        classroom_id = @memberships&.primary_for(student_id: session.student_id)&.classroom_id
        @event_log.record(event: Entities::Analytics::Event.new(
          name: "exercise_completed", user_id: session.student_id, role: "student", school_id: actor.school_id, classroom_id:, occurred_at: now,
          dedup_key: "done:#{session.public_id}",
          properties: { exercise_id: session.exercise_id, medal: badge_level&.to_s, score: score_percent.to_f,
                        duration_s: [ (now - session.started_at).to_i, 0 ].max, assigned: !session.classroom_assignment_id.nil? }
        ))
        @event_log.record(event: Entities::Analytics::Event.active_day(user_id: session.student_id, role: "student", school_id: actor.school_id,
                                                                       classroom_id:, at: now))
      end

      # Les réponses données (tentatives non unanswered), plus les questions du cahier, qui n'ont aucun champ. Au moins une : la copie est
      # traitée. Le même compte que Queries::Assessment::Medals::ANSWERED_SQL, qui le relit pour les écrans.
      def answered_count(questions, attempts)
        attempts.count { !it.unanswered } + questions.count { it.kind::INPUT == :none }
      end

      # [[points, part juste]] des seules questions corrigées automatiquement de l'exercice : une réponse rédigée ou un cahier ne compte
      # jamais, une question sans tentative est fausse, une tentative d'une autre question est ignorée (menace I11). La part juste
      # est 1 ou 0 pour une case, cases justes / cases sinon (Grading.share).
      def graded(questions, attempts)
        attempts = attempts.to_h { [ it.question_id, it ] }
        questions.select(&:auto_graded?)
                 .map { |question| [ question.points, Entities::Assessment::Grading.share(question, attempts[question.id]) ] }
      end

      # Un badge ne monte que vers un palier strictement supérieur (ADR-0033).
      def award(session, badge_level, now)
        current = @badges.find(student_id: session.student_id, exercise_id: session.exercise_id)
        return false unless Entities::Assessment::Grading.upgrade?(current_level(current), badge_level)

        @badges.upsert(badge: Entities::Assessment::Badge.new(student_id: session.student_id, exercise_id: session.exercise_id,
                                                              session_id: session.id, level: badge_level, awarded_at: now))
        true
      end

      def current_level(badge)
        badge.level if badge
      end

      # ADR-0043 (amendement ouverture-remediation) : ouverte ou comptée sous l'Or (Bronze, Argent), résolue à l'Or ; une copie vide ne fait rien.
      def settle_gap(session, essential_id, score_percent, now, treated:)
        return if essential_id.nil?

        pending = @gaps.pending_for(student_id: session.student_id, essential_id:)
        decision = Entities::Assessment::GapDecision.call(score_percent:, pending_gap: pending, session_kind: session.kind, treated:)
        return if decision == :none
        return @gaps.open(student_id: session.student_id, essential_id:, source_session_id: session.id, at: now) if decision == :open
        return @gaps.increment(id: pending.id) if decision == :increment

        @gaps.resolve(id: pending.id, status: decision.to_s, session_id: session.id, at: now)
      end
    end
  end
end
