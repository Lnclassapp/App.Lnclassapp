# 🧠 DOMAINE · UseCases::School::ReviewJoinRequest
# Rôle : l'équipe valide (rattache) ou refuse un enseignant inscrit sans code, depuis la fiche ; chaque décision est auditée
# ADR  : 0026, 0028, 0063, 0103, ADR-XXXX-evenements-d-usage-v2 (school_joined) · UDR : 0050 · audit B-015
module UseCases
  module School
    class ReviewJoinRequest
      DECISIONS = %w[approve reject].freeze

      # teacher_materials : Ports::Identity::TeacherMaterialRepositoryPort ; le rattaché reçoit sa dernière liste (ADR-0103 §4.4).
      # schools, departures : validation seulement, comme VouchPolicy et JoinSchoolWithCode (audit B-015).
      # event_log : Ports::Analytics::EventLogPort, facultatif (school_joined à la validation).
      def initialize(join_requests:, audit_log:, policy:, transaction:, clock:, teacher_materials:, schools:, departures:, event_log: nil)
        @event_log = event_log
        @schools = schools
        @departures = departures
        @join_requests = join_requests
        @teacher_materials = teacher_materials
        @audit_log = audit_log
        @policy = policy
        @transaction = transaction
        @clock = clock
      end

      # decision : "approve" | "reject".
      # → Result(JoinRequest) | :forbidden | :invalid | :not_found | :conflict (déjà traitée ; validation : école inactive
      #   [base school_inactive] ou départ ouvert [base departure_open])
      def call(actor:, public_id:, decision:)
        allowed = @policy.call(actor:)
        return allowed if allowed.failure?
        return Shared::Result.failure(:invalid, errors: { decision: [ :inclusion ] }) unless DECISIONS.include?(decision)

        request = @join_requests.find_by_public_id(public_id:)
        return Shared::Result.failure(:not_found) if request.nil?
        return Shared::Result.failure(:conflict, errors: { base: [ :already_decided ] }) unless request.pending?

        unavailable = unavailable_for_approval(request, decision)
        return unavailable if unavailable

        now = @clock.now
        @transaction.call do
          decided = decide(request, decision, actor, now)
          next decided if decided.failure?

          record(actor, request, decision == "approve" ? "join_request_approved" : "join_request_rejected", now)
          Shared::Result.success(request)
        end
      end

      private

      # Valider rattache : l'école doit être active et l'enseignant sans départ ouvert (refuser reste toujours possible).
      def unavailable_for_approval(request, decision)
        return unless decision == "approve"
        return Shared::Result.failure(:conflict, errors: { base: [ :school_inactive ] }) unless @schools.find_by_id(id: request.school_id)&.active?
        return unless @departures.open_for(teacher_id: request.teacher_id, school_id: request.school_id)

        Shared::Result.failure(:conflict, errors: { base: [ :departure_open ] })
      end

      def decide(request, decision, actor, now)
        return @join_requests.reject(id: request.id, decided_by_id: actor.user_id, at: now) if decision == "reject"

        approved = @join_requests.approve(id: request.id, decided_by_id: actor.user_id, via: "team", at: now)
        if approved.success?
          @teacher_materials.inherit(teacher_id: request.teacher_id, school_id: request.school_id, from_school_id: nil, at: now)
          log_joined(request, now)
        end
        approved
      end

      # school_joined, voie « request » : l'enseignant rattaché est l'utilisateur du fait. Le journal ne fait jamais échouer la validation.
      def log_joined(request, now)
        return unless @event_log

        @event_log.record(event: Entities::Analytics::Event.new(
          name: "school_joined", user_id: request.teacher_id, role: "teacher", school_id: request.school_id, occurred_at: now,
          dedup_key: "school:#{request.teacher_id}:#{request.school_id}", properties: { via: "request" }
        ))
      end

      def record(actor, request, change, now)
        @audit_log.record(action: "school.changed", actor_id: actor.user_id, at: now, subject_type: "School",
                          subject_id: request.school_id,
                          metadata: { change:, join_request: request.public_id, teacher_id: request.teacher_id })
      end
    end
  end
end
