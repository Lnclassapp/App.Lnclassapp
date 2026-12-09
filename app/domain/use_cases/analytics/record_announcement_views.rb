# 🧠 DOMAINE · UseCases::Analytics::RecordAnnouncementViews
# Rôle : écrit la première ouverture des annonces affichées à un lecteur (announcement_viewed), une fois par annonce et par lecteur
# ADR  : ADR-XXXX-evenements-d-usage-v2 (§4.2, §4.3) · appelé par le contrôleur après l'autorisation de la page ; RecordOwnUsagePolicy : tout compte connecté, sur son propre compte
module UseCases
  module Analytics
    class RecordAnnouncementViews
      NAME = "announcement_viewed".freeze
      # Un public_id est un base58 de 14 signes : tout autre texte n'est pas une annonce et n'entre pas dans le journal.
      PUBLIC_ID = /\A[A-Za-z0-9]{10,20}\z/

      # event_log : Ports::Analytics::EventLogPort ; policy : Policies::Analytics::RecordOwnUsagePolicy ; clock : répond à #now.
      def initialize(event_log:, policy:, clock:)
        @event_log = event_log
        @policy = policy
        @clock = clock
      end

      # cards : les cartes affichées, répondant à public_id, audio? et dismissed? (InboxQuery::MessageCard). Une annonce
      # masquée par le lecteur n'est pas ouverte. La clé est l'empreinte de « nom, annonce, lecteur » : aucun identifiant
      # public dans la clé ni dans les propriétés (seule la présence d'un audio est écrite).
      # → Result(nombre de cartes lues) | :forbidden
      def call(actor:, cards:)
        allowed = @policy.call(actor:)
        return allowed if allowed.failure?

        now = @clock.now
        shown = cards.reject { it.dismissed? || !PUBLIC_ID.match?(it.public_id.to_s) }
        # Le résultat du journal n'est pas une erreur : un échec est déjà signalé par l'adaptateur, la page continue.
        shown.each { @event_log.record(event: event(actor, it, now)) }
        Shared::Result.success(shown.size)
      end

      private

      def event(actor, card, now)
        Entities::Analytics::Event.new(
          name: NAME, user_id: actor.user_id, role: actor.role.to_s, school_id: actor.school_id, occurred_at: now,
          dedup_key: "ann:#{Digest::SHA256.hexdigest("#{NAME}:#{card.public_id}:#{actor.user_id}")}",
          properties: { has_audio: card.audio? ? true : false }
        )
      end
    end
  end
end
