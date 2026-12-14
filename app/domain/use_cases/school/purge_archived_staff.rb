# 🧠 DOMAINE · UseCases::School::PurgeArchivedStaff
# Rôle : la tâche du jour supprime chaque compte direction archivé avant l'échéance : tout ce qu'efface AnonymizeUser pour
#        un compte sans classe, puis le rattachement ; journal daté ; une transaction par compte
# ADR  : 0028, 0036 (§4), 0077 (§4.3, §4.5), 0151 (journal d'usage, suivi d'entretien)
module UseCases
  module School
    class PurgeArchivedStaff
      # deleted : comptes supprimés ; failed : [Failure] des comptes en échec, rejoués la nuit suivante (user_id et classe de
      # l'exception, jamais son message : aucune donnée personnelle).
      # Un compte restauré entre la lecture de la liste et son tour n'est ni supprimé ni en échec : il est sauté.
      Purged = Data.define(:deleted, :failed)
      Failure = Data.define(:user_id, :error)

      def initialize(staffs:, users:, sessions:, photos:, login_attempts:, invitations:, second_factors:, pin_recoveries:, usage_data:, audit_log:,
                     transaction:, policy:, clock:)
        @staffs = staffs
        @users = users
        @sessions = sessions
        @photos = photos
        @login_attempts = login_attempts
        @invitations = invitations
        @second_factors = second_factors
        @pin_recoveries = pin_recoveries
        @usage_data = usage_data
        @audit_log = audit_log
        @transaction = transaction
        @policy = policy
        @clock = clock
      end

      # at : l'échéance, archivés strictement avant (now - RETENTION_DAYS). → success(Purged) | :forbidden
      # Un compte en échec n'arrête pas les suivants : sa transaction est annulée, il reste archivé et repasse le lendemain.
      def call(at:, actor: nil)
        allowed = @policy.call(actor:)
        return allowed if allowed.failure?

        now = @clock.now
        outcomes = @staffs.archived_before(at:).map { |staff| outcome(staff, at, now) }
        Shared::Result.success(Purged.new(deleted: outcomes.count { it == :deleted },
                                          failed: outcomes.grep(Failure)))
      end

      private

      # Revue de sécurité du Lot C, constat 1 : sous le verrou de l'établissement, le rattachement est relu avant tout effacement.
      def outcome(staff, at, now)
        @transaction.call do
          next :skipped unless @staffs.claim_for_purge(user_id: staff.user_id, before: at)

          purge(staff, now)
          :deleted
        end
      rescue StandardError => error
        Failure.new(user_id: staff.user_id, error: error.class.name)
      end

      # L'ordre d'AnonymizeUser, sans adhésions ni données d'apprentissage, propres aux élèves (ADR-0077 §4.3 amendé). Le nom
      # de l'ADR-0036 §4 : « Compte supprimé ». Les tentatives de connexion portent le numéro, lu avant d'être effacé.
      def purge(staff, now)
        user_id = staff.user_id
        contact = @users.find(id: user_id).contact
        @photos.remove(user_id:)
        @login_attempts.destroy_all_for(user_id:, contact:)
        @invitations.destroy_all_for(user_id:, contact:)
        @users.anonymize(user_id:, first_name: UseCases::Identity::AnonymizeUser::FIRST_NAME,
                         last_name: UseCases::Identity::AnonymizeUser::LAST_NAME, at: now)
        @sessions.destroy_all_for(user_id:)
        @second_factors.reset(user_id:)
        @pin_recoveries.destroy_all_for(user_id:)
        @usage_data.erase_for(user_id:)
        @staffs.delete(user_id:)
        @audit_log.record(action: "school_staff.deleted", actor_id: nil, at: now, subject_type: "User", subject_id: user_id,
                          metadata: { school_id: staff.school_id })
      end
    end
  end
end
