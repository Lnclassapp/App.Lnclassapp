# 🧠 DOMAINE · UseCases::Analytics::RecordOutboundShare
# Rôle : écrit les deux faits d'un lien sortant vers WhatsApp (reminder_sent, class_link_shared) avant la redirection du contrôleur
# ADR  : ADR-XXXX-evenements-d-usage-v2 (§4.1, §6) · appelé après l'autorisation du contrôleur ; RecordUsagePolicy limite l'écriture à l'enseignant et à la direction, sur leur compte ; la destination n'entre jamais ici
module UseCases
  module Analytics
    class RecordOutboundShare
      KINDS = %w[classroom school].freeze
      CHANNEL = "whatsapp".freeze

      # event_log : Ports::Analytics::EventLogPort ; policy : Policies::Analytics::RecordUsagePolicy ; clock : répond à #now.
      def initialize(event_log:, policy:, clock:)
        @event_log = event_log
        @policy = policy
        @clock = clock
      end

      # Relance « les N sur WhatsApp » : l'enseignant seul. Pas de clé d'unicité : chaque relance compte.
      # → Result(true) | :forbidden (ni enseignant, ni compte)
      def reminder(actor:, assignment_id:, count:, classroom_id:)
        return Shared::Result.failure(:forbidden) unless actor&.teacher? && @policy.call(actor:).success?

        write(Entities::Analytics::Event.new(
          name: "reminder_sent", user_id: actor.user_id, role: "teacher", school_id: actor.school_id, classroom_id:, occurred_at: @clock.now,
          properties: { assignment_id:, count:, channel: CHANNEL }
        ))
      end

      # Partage WhatsApp du lien de la classe ou de l'établissement : enseignant et direction ; l'équipe passe sans rien écrire.
      # → Result(true) | :invalid (genre inconnu) | :forbidden (élève, visiteur)
      def link(actor:, kind:, classroom_id: nil)
        return Shared::Result.failure(:invalid, errors: { kind: [ :inclusion ] }) unless KINDS.include?(kind)
        return Shared::Result.success(true) if actor&.team?
        return Shared::Result.failure(:forbidden) if @policy.call(actor:).failure?

        write(Entities::Analytics::Event.link_shared(user_id: actor.user_id, role: actor.role.to_s, school_id: actor.school_id, kind:,
                                                     channel: CHANNEL, at: @clock.now, classroom_id:))
      end

      private

      # Le résultat du journal n'est pas une erreur : un échec est déjà signalé par l'adaptateur, la redirection continue.
      def write(event)
        @event_log.record(event:)
        Shared::Result.success(true)
      end
    end
  end
end
