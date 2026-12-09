# 🧠 DOMAINE · UseCases::Assessment::StartExerciseSession
# Rôle : l'élève démarre ou reprend un exercice publié ; « Recommencer » abandonne la session ouverte et en ouvre une autre
# ADR  : 0026, 0028, 0043, 0048, 0054, 0115, 0121 (attach_assignment), 0126 (contexte billing, §4.6 : garde d'accès), journal-evenements-analytics (exercise_started), ADR-XXXX-evenements-d-usage-v2 (exercise_abandoned)
module UseCases
  module Assessment
    class StartExerciseSession
      # event_log : Ports::Analytics::EventLogPort, facultatif.
      def initialize(exercises:, sessions:, gaps:, memberships:, assignments:, policy:, transaction:, clock:, access:, event_log: nil)
        @exercises = exercises
        @sessions = sessions
        @gaps = gaps
        @memberships = memberships
        @assignments = assignments
        @policy = policy
        @transaction = transaction
        @clock = clock
        @access = access
        @event_log = event_log
      end

      # → Result(ExerciseSession) | :not_found (exercice absent, ou non publié : le brouillon n'existe pas pour l'élève)
      #   | :forbidden | :conflict (en pause après 3 copies d'affilée, ADR-0115 : errors base [:paused] et resume_at, l'heure de reprise)
      #   | :locked (élève dont la période gratuite est finie et sans abonnement : errors base [:subscription_required], rien n'est écrit)
      #   attach_assignment: false → la session n'est rattachée à aucune assignation (copie d'entraînement refaite après le rendu d'un devoir)
      def call(actor:, exercise_public_id:, restart: false, attach_assignment: true)
        exercise = @exercises.find_by_public_id(public_id: exercise_public_id)
        return Shared::Result.failure(:not_found) if exercise.nil?

        allowed = @policy.call(actor:, exercise:)
        return Shared::Result.failure(:not_found) if allowed.errors.fetch(:base, []).include?(:not_published)
        return allowed if allowed.failure?
        return Shared::Result.failure(:locked, errors: { base: [ :subscription_required ] }) if @access.call(student_id: actor.user_id, at: @clock.now).blocked?

        @transaction.call { open_session(actor, exercise, restart, attach_assignment) }
      end

      private

      # L'index partiel tranche un double clic : start renvoie alors la session déjà ouverte.
      # Reprendre la copie ouverte n'est pas une nouvelle copie : la pause ne la touche pas.
      def open_session(actor, exercise, restart, attach_assignment)
        current = @sessions.started_for(student_id: actor.user_id, exercise_id: exercise.id)
        return Shared::Result.success(current) if current && !restart

        resume_at = paused_until(actor, exercise)
        return Shared::Result.failure(:conflict, errors: { base: [ :paused ], resume_at: }) if resume_at

        Shared::Result.success(begin_session(actor, exercise, current, attach_assignment))
      end

      def paused_until(actor, exercise)
        completions = @sessions.recent_completions(student_id: actor.user_id, exercise_id: exercise.id)
        Entities::Assessment::RestartPause.resume_at(completions:, now: @clock.now)
      end

      def begin_session(actor, exercise, current, attach_assignment)
        if current
          @sessions.abandon(id: current.id, at: @clock.now)
          log_abandon(actor, current)
        end
        started = @sessions.start(session: new_session(actor, exercise, attach_assignment))
        log_start(actor, started)
        started
      end

      # exercise_started (clé start:<séance>) : une séance ouverte, jamais une reprise. Le journal ne fait jamais échouer le démarrage.
      def log_start(actor, session)
        return unless @event_log

        classroom_id = @memberships.primary_for(student_id: actor.user_id)&.classroom_id
        @event_log.record(event: Entities::Analytics::Event.new(
          name: "exercise_started", user_id: actor.user_id, role: "student", school_id: actor.school_id, classroom_id:, occurred_at: @clock.now,
          dedup_key: "start:#{session.public_id}",
          properties: { exercise_id: session.exercise_id, assigned: !session.classroom_assignment_id.nil?, kind: session.kind }
        ))
      end

      # exercise_abandoned (clé abandon:<séance>) : « Recommencer » ferme la séance ouverte avant d'en ouvrir une autre ; réponses données
      # et devoir rattaché, jamais le contenu. Le journal ne fait jamais échouer le redémarrage.
      def log_abandon(actor, session)
        return unless @event_log

        classroom_id = @memberships.primary_for(student_id: actor.user_id)&.classroom_id
        @event_log.record(event: Entities::Analytics::Event.new(
          name: "exercise_abandoned", user_id: actor.user_id, role: "student", school_id: actor.school_id, classroom_id:, occurred_at: @clock.now,
          dedup_key: "abandon:#{session.public_id}",
          properties: { exercise_id: session.exercise_id, answered: session.answered_count, assigned: !session.classroom_assignment_id.nil? }
        ))
      end

      # Le nombre de questions est figé au démarrage (ADR-0054) ; une lacune en attente fait une remédiation (ADR-0043).
      def new_session(actor, exercise, attach_assignment)
        gap = @gaps.pending_for(student_id: actor.user_id, essential_id: exercise.essential_id)
        Entities::Assessment::ExerciseSession.new(
          id: nil, public_id: nil, student_id: actor.user_id, exercise_id: exercise.id, status: "started",
          question_count: exercise.questions.size, answered_count: 0, correct_count: 0, progress_percent: 0,
          score_percent: nil, kind: gap ? "remediation" : "standard", knowledge_gap_id: gap_id(gap),
          classroom_assignment_id: (assignment_id(actor, exercise) if attach_assignment), started_at: @clock.now, completed_at: nil
        )
      end

      def gap_id(gap)
        gap.id if gap
      end

      # Rattachée à l'assignation active de l'exercice dans la classe principale de l'élève (ADR-0048), sinon à rien.
      def assignment_id(actor, exercise)
        membership = @memberships.primary_for(student_id: actor.user_id)
        return unless membership && membership.classroom_active?

        assignable = Entities::Classroom::Assignable.new(type: "Exercise", id: exercise.id, key: exercise.public_id)
        assignment = @assignments.active_for(classroom_id: membership.classroom_id, assignable:)
        assignment.id if assignment
      end
    end
  end
end
