# 🧠 DOMAINE · UseCases::Analytics::RecordView
# Rôle : écrit une consultation (followup_viewed : suivi d'un devoir ou fiche d'un élève) pour l'enseignant ou la direction qui regarde, une fois par objet et par jour
# ADR  : ADR-XXXX-evenements-d-usage-v2 (§4.1, §4.3) · appelé par le contrôleur après l'autorisation de la page ; RecordUsagePolicy limite l'écriture à l'enseignant et à la direction, sur leur compte
module UseCases
  module Analytics
    class RecordView
      NAME = "followup_viewed".freeze
      OBJECTS = %w[assignment student].freeze

      # event_log : Ports::Analytics::EventLogPort ; policy : Policies::Analytics::RecordUsagePolicy ; clock : répond à #now.
      def initialize(event_log:, policy:, clock:)
        @event_log = event_log
        @policy = policy
        @clock = clock
      end

      # object : « assignment » ou « student » ; object_id : l'identifiant public de l'objet (haché dans la clé d'unicité, jamais une propriété) ;
      # classroom_id : l'identifiant interne de la classe regardée.
      # assignment_id : l'identifiant interne du devoir (même forme que reminder_sent), écrit seulement pour « assignment » : jamais d'identifiant d'élève.
      # → Result(true : écrit ou déjà écrit | false : rien à écrire, l'équipe par exemple : la page reste lue) | :invalid (objet hors liste)
      def call(actor:, object:, object_id:, classroom_id: nil, assignment_id: nil)
        return Shared::Result.failure(:invalid, errors: { object: [ :inclusion ] }) unless OBJECTS.include?(object)
        return Shared::Result.success(false) if @policy.call(actor:).failure?

        now = @clock.now
        # La clé ne porte aucun identifiant public : elle est l'empreinte de « acteur, objet, id, jour » (ADR §4.1).
        fingerprint = Digest::SHA256.hexdigest("#{actor.user_id}:#{object}:#{object_id}:#{now.utc.to_date.iso8601}")
        # Le résultat du journal n'est pas une erreur : un échec est déjà signalé par l'adaptateur, la consultation continue.
        @event_log.record(event: Entities::Analytics::Event.new(
          name: NAME, user_id: actor.user_id, role: actor.role.to_s, school_id: actor.school_id, classroom_id:, occurred_at: now,
          dedup_key: "view:#{fingerprint}", properties: properties(object, assignment_id)
        ))
        Shared::Result.success(true)
      end

      private

      # Un devoir porte son numéro (croisable avec reminder_sent) ; une fiche d'élève ne porte que l'objet.
      def properties(object, assignment_id)
        object == "assignment" && assignment_id ? { object:, assignment_id: } : { object: }
      end
    end
  end
end
