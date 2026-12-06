# 🧠 DOMAINE · UseCases::Classroom::AssignExerciseBatch
# Rôle : l'enseignant de la classe envoie de 1 à 10 exercices en un devoir : une assignation ordinaire par exercice, toutes du même
#        envoi, échéance au prochain jour de séance de l'auteur ; un exercice déjà assigné à la classe est écarté et nommé
# ADR  : 0035, 0048, 0072, sujets-de-devoir (ajout du 2026-10-30), 0147 (amendement II : un envoi demande un passage de notifications), XXXX (journal d'événements)
module UseCases
  module Classroom
    class AssignExerciseBatch
      # created : Array<Assignment> dans l'ordre choisi ; skipped : Array<Assignable> déjà assignées (actives) à la classe.
      Sent = Data.define(:classroom, :created, :skipped)

      class Refused < StandardError
        attr_reader :result

        def initialize(result)
          @result = result
          super("envoi refusé")
        end
      end

      MAX_EXERCISES = 10
      # Les identifiants viennent du navigateur : une liste plus longue que cela n'est pas une sélection, elle n'est pas lue.
      MAX_SUBMITTED = 50
      PUBLIC_ID_LENGTH = 14

      # push_pass : PushPassPort, demandé dès qu'au moins un exercice part (« Exercice assigné » part tout de suite).
      def initialize(classrooms:, assignments:, session_days:, transaction:, policy:, session_days_policy:, clock:, push_pass:, event_log:)
        @classrooms = classrooms
        @assignments = assignments
        @session_days = session_days
        @transaction = transaction
        @policy = policy
        @session_days_policy = session_days_policy
        @clock = clock
        @push_pass = push_pass
        @event_log = event_log
      end

      # exercise_public_ids : ce que le navigateur a envoyé, jamais cru (inconnus, doublons, liste trop longue, valeurs qui ne sont pas du texte).
      # → Result(Sent) | :not_found (classe) | :forbidden (droits, classe archivée) | :invalid (de 1 à 10 exercices :
      #   base: [:invalid_count] ; un exercice inconnu ou non publié : base: [:unknown_exercise] ; aucun jour de séance : weekdays: [:blank]) |
      #   :conflict (base: [:other_level]). Un refus n'écrit rien : le choix et les droits se vérifient avant l'écriture de l'envoi.
      def call(actor:, classroom_public_id:, exercise_public_ids:, weekdays: nil, expected_due_on: nil)
        classroom = @classrooms.find_by_public_id(public_id: classroom_public_id)
        return Shared::Result.failure(:not_found) if classroom.nil?

        allowed = @policy.call(actor:, classroom:)
        return allowed if allowed.failure?

        keys = keys_of(exercise_public_ids)
        return Shared::Result.failure(:invalid, errors: { base: [ :invalid_count ] }) unless keys&.size&.between?(1, MAX_EXERCISES)

        if weekdays
          can_set_days = @session_days_policy.call(actor:, classroom:)
          return can_set_days if can_set_days.failure?

          input = Dtos::Classroom::SessionDaysInput.new(classroom_public_id:, weekdays:)
          return Shared::Result.failure(:invalid, errors: input.errors.to_hash) unless input.valid?

          weekdays = input.weekdays
        end

        assignables = readable_assignables(classroom, keys)
        return assignables if assignables.is_a?(Shared::Result)

        send_batch(actor, classroom, assignables, weekdays:, expected_due_on:)
      end

      private

      # → Array<String> sans doublon, dans l'ordre reçu | nil (ce n'est pas une liste, ou elle est trop longue).
      def keys_of(submitted)
        return unless submitted.is_a?(Array) && submitted.size <= MAX_SUBMITTED

        submitted.grep(String).map(&:strip).reject(&:empty?).uniq
      end

      # UDR enseignant §3.13 : un enseignant sans jours pour la classe ne reçoit pas d'échéance muette ; il les donne en assignant un
      # exercice (la modale). L'équipe, que la policy des jours refuse, envoie sans échéance (ADR-0072 §4.3).
      def due_on_for(actor, classroom, today, weekdays)
        days = if weekdays
          Entities::Classroom::SessionDays.new(weekdays:)
        else
          @session_days.for(teacher_id: actor.user_id, classroom_id: classroom.id)
        end
        teacher = @session_days_policy.call(actor:, classroom:).success?
        return Shared::Result.failure(:invalid, errors: { weekdays: [ :blank ] }) if teacher && days.none?

        days.next_after(today)
      end

      # Chaque exercice : publié, parents publiés (ADR-0035), du niveau de la classe (UDR-0013, amendement du 2026-10-01).
      def readable_assignables(classroom, keys)
        resolved = keys.map { @assignments.resolve_assignable(type: "Exercise", key: it) }
        return Shared::Result.failure(:invalid, errors: { base: [ :unknown_exercise ] }) if resolved.any? { it.nil? || !it.readable? }
        return Shared::Result.failure(:conflict, errors: { base: [ :other_level ] }) unless resolved.all? { same_level?(classroom, it) }

        resolved.map(&:assignable)
      end

      def same_level?(classroom, resolved)
        Entities::Catalog::LevelAudience.new(pairs: [ [ classroom.level_id, classroom.series_id ] ]).covers?(**resolved.course_level)
      end

      def send_batch(actor, classroom, assignables, weekdays:, expected_due_on:)
        now = @clock.now
        batch_public_id = SecureRandom.base58(PUBLIC_ID_LENGTH)
        created = @transaction.call do
          due_on = due_on_for(actor, classroom, now.to_date, weekdays)
          raise Refused, due_on if due_on.is_a?(Shared::Result)
          if expected_due_on && expected_due_on != due_on&.iso8601
            raise Refused, Shared::Result.failure(:conflict, errors: { base: [ :due_changed ] })
          end

          kept = weekdays.nil? || @session_days.replace(teacher_id: actor.user_id, classroom_id: classroom.id, weekdays:, at: now)
          raise Refused, Shared::Result.failure(:forbidden) unless kept

          assignments = assignables.map do |assignable|
            Entities::Classroom::Assignment.new(id: nil, public_id: nil, classroom_id: classroom.id, assignable:, status: "active",
                                                assigned_by_id: actor.user_id, assigned_at: now, archived_at: nil, due_on:, batch_public_id:)
          end
          written = @assignments.create_batch(assignments:)
          raise Refused, written if written.failure?

          # Un envoi entièrement écarté ne change pas les jours saisis dans la confirmation.
          if weekdays && written.value.created.empty?
            raise Refused, Shared::Result.success(Sent.new(classroom:, created: [], skipped: written.value.skipped))
          end

          written
        end

        if created.value.created.any?
          @push_pass.request
          log_sent(actor, classroom, batch_public_id, created.value.created.size, now)
        end
        Shared::Result.success(Sent.new(classroom:, created: created.value.created, skipped: created.value.skipped))
      rescue Refused => e
        e.result
      end

      # Un `assignment_created` par classe (clé assign:<envoi>:<classe>), et le premier geste du jour de l'enseignant (une ligne par jour).
      # Le journal ne fait jamais échouer l'envoi : le retour de record n'est pas lu.
      def log_sent(actor, classroom, batch_public_id, count, now)
        @event_log.record(event: Entities::Analytics::Event.new(
          name: "assignment_created", user_id: actor.user_id, role: actor.role.to_s, school_id: classroom.school_id, classroom_id: classroom.id,
          occurred_at: now, dedup_key: "assign:#{batch_public_id}:#{classroom.id}", properties: { exercises: count }
        ))
        return unless actor.teacher?

        @event_log.record(event: Entities::Analytics::Event.active_day(user_id: actor.user_id, role: "teacher", school_id: classroom.school_id,
                                                                        at: now))
      end
    end
  end
end
