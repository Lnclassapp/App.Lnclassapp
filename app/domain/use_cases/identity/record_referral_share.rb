# 🧠 DOMAINE · UseCases::Identity::RecordReferralShare
# Rôle : enregistre un clic « Partager » (canal, date) d'un enseignant d'un établissement actif ; rien d'autre n'est gardé
# ADR  : 0028, 0049, 0063, 0094 (§11 : les deux liens, depuis l'établissement courant), XXXX (journal d'événements) · UDR : 0050, 0098 (§3.6)
module UseCases
  module Identity
    class RecordReferralShare
      def initialize(referrals:, schools:, policy:, clock:, event_log:)
        @referrals = referrals
        @schools = schools
        @policy = policy
        @clock = clock
        @event_log = event_log
      end

      # → success | :forbidden (pas d'établissement actif, pas de jeton) | :invalid (canal inconnu)
      def call(actor:, channel:)
        school = @schools.find_by_id(id: actor.school_id) if actor&.school_id
        allowed = @policy.call(actor:, school:)
        return allowed if allowed.failure?
        # Sans jeton (enseignant sans profil), il n'y a pas de lien à partager : rien n'est compté.
        return Shared::Result.failure(:forbidden) if @referrals.referral_token_for(user_id: actor.user_id).nil?
        return Shared::Result.failure(:invalid, errors: { channel: [ :inclusion ] }) unless Entities::Identity::ShareChannel.valid?(channel)

        recorded = @referrals.record_share(user_id: actor.user_id, channel:, at: @clock.now)
        log_share(actor, channel) if recorded.success?
        recorded
      end

      private

      # Pas de clé d'unicité : chaque clic compte. Le journal ne fait jamais échouer le partage (retour de record non lu).
      def log_share(actor, channel)
        @event_log.record(event: Entities::Analytics::Event.new(
          name: "share_clicked", user_id: actor.user_id, role: "teacher", school_id: actor.school_id, occurred_at: @clock.now,
          properties: { channel: }
        ))
      end
    end
  end
end
