# 🧠 DOMAINE · UseCases::Classroom::CreateClassroom
# Rôle : l'équipe ajoute une classe à un établissement pour l'année scolaire en cours ; le repository tire son code
# ADR  : 0026, 0028, 0030, 0041, 0059, XXXX (journal d'événements) · UDR : 0031
module UseCases
  module Classroom
    class CreateClassroom
      def initialize(classrooms:, schools:, taxonomy:, policy:, clock:, event_log:)
        @classrooms = classrooms
        @schools = schools
        @taxonomy = taxonomy
        @policy = policy
        @clock = clock
        @event_log = event_log
      end

      # dto : Dtos::Classroom::ClassroomInput.
      # → Result(Classroom) | :forbidden | :invalid | :not_found (établissement)
      #   | :conflict (établissement désactivé ou en brouillon, nom pris)
      def call(actor:, dto:)
        allowed = @policy.call(actor:)
        return allowed if allowed.failure?
        return Shared::Result.failure(:invalid, errors: dto.errors.to_hash) unless dto.valid?

        school = @schools.find_by_public_id(public_id: dto.school_public_id)
        return Shared::Result.failure(:not_found) if school.nil?
        return Shared::Result.failure(:conflict, errors: { base: [ :school_inactive ] }) if school.status == "inactive"
        # Décision du porteur (2026-09-27) : un établissement en brouillon est activé avant de recevoir une classe.
        return Shared::Result.failure(:conflict, errors: { base: [ :school_draft ] }) if school.status == "draft"

        placement = Entities::Classroom::Placement.resolve(school:, level_slug: dto.level_slug, series_slug: dto.series_slug,
                                                           lookup: @taxonomy.lookup)
        return placement if placement.failure?

        created = @classrooms.create(classroom: Entities::Classroom::Classroom.new(
          school_id: school.id, school_year: Entities::Classroom::SchoolYear.current(@clock.now.to_date), status: "active",
          **placement.value.ids, **dto.to_h
        ))
        log_created(actor, created.value, dto.level_slug) if created.success?
        created
      end

      private

      # Le journal ne fait jamais échouer la création (ADR journal d'événements §4.4) : le retour de record n'est pas lu.
      def log_created(actor, classroom, level_slug)
        @event_log.record(event: Entities::Analytics::Event.new(
          name: "class_created", user_id: actor.user_id, role: actor.role.to_s, school_id: classroom.school_id, classroom_id: classroom.id,
          occurred_at: @clock.now, dedup_key: "class:#{classroom.id}", properties: { level: level_slug }
        ))
      end
    end
  end
end
