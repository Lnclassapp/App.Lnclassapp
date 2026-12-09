# 🔌 INFRA · Queries::Analytics::TeamInboxQuery
# Rôle : lectures de l'accueil de l'équipe (lecture seule) : « À traiter », inscrits du jour, élèves apprenants d'une période, établissements à risque
# ADR  : XXXX (événements d'usage v2) §4.3.5 · UDR : XXXX (cockpit de l'équipe) ; maquette equipe-accueil.html
module Queries
  module Analytics
    # Mêmes méthodes et arguments que Ports::Analytics::TeamInboxReadPort (`kinds` en plus pour « À traiter »). Une requête par source ;
    # le journal brut n'est lu que sur la période du pouls (sept jours au plus, index nom + jour).
    class TeamInboxQuery
      InboxItem = Entities::Analytics::InboxItem

      # Les `limit` lignes les plus anciennes des sources demandées. Les `limit` plus anciennes de l'union sont parmi les `limit`
      # plus anciennes de chaque source : chaque source n'en lit pas davantage.
      # reference : l'identifiant public du signalement (le message), de l'établissement qui décide (une demande d'enseignant se
      # valide depuis sa fiche) ou du compte (demande de suppression) ; account : le nom de l'auteur du message (celui de l'invité pour un enseignant invité, nil si un élève invité n'en a pas).
      def pending_items(limit:, kinds: InboxItem::KINDS)
        items = (InboxItem::KINDS & kinds).flat_map { |kind| send(kind, limit) }
        InboxItem.oldest_first(items).first(limit)
      end

      def signups_on(date:)
        Orm::AnalyticsEvent.where(name: "signup_completed", occurred_on: date).count
      end

      # nil sans élève apprenant : « — » plutôt que 0.
      def learners_between(from:, to:)
        count = Orm::AnalyticsEvent.where(name: Entities::Analytics::CockpitRules::LEARNER_EVENT, role: "student", occurred_on: from..to)
                                   .where.not(user_id: nil).distinct.count(:user_id)
        count.zero? ? nil : count
      end

      def at_risk_schools_count(week:)
        SchoolHealthQuery.new.call(week:).count { it[:trend].status == :at_risk }
      end

      private

      # Un message signalé n'est qu'une ligne, aussi ancienne que son premier signalement non traité.
      def study_room_report(limit)
        Orm::StudyRoomReport.where(resolved_at: nil).joins(:study_room_post)
                            .joins("LEFT JOIN users ON users.id = study_room_posts.author_id")
                            .joins("LEFT JOIN private_study_room_invitations i ON i.id = study_room_posts.author_invitation_id")
                            .group("study_room_posts.id", "study_room_posts.public_id", "users.first_name", "users.last_name", "i.guest_name")
                            .order(Arel.sql("MIN(study_room_reports.created_at)")).limit(limit)
                            .pluck("study_room_posts.public_id", "users.first_name", "users.last_name", "i.guest_name", Arel.sql("MIN(study_room_reports.created_at)"))
                            .map { |public_id, first, last, guest, since| InboxItem.new(kind: :study_room_report, reference: public_id, account: first ? "#{first} #{last}" : guest, since:) }
      end

      def pending_teacher(limit)
        Orm::SchoolJoinRequest.where(status: "pending").joins(:teacher, :school).order(:created_at, :id).limit(limit)
                              .pluck("schools.public_id", "users.first_name", "users.last_name", "schools.name", :created_at)
                              .map { |public_id, first, last, school, since| InboxItem.new(kind: :pending_teacher, reference: public_id, account: "#{first} #{last} · #{school}", since:) }
      end

      def deletion_request(limit)
        Orm::AccountDeletionRequest.where(status: Entities::Identity::DeletionRequest::PENDING).joins(:user).order(:requested_on, :id).limit(limit)
                                   .pluck("users.public_id", "users.first_name", "users.last_name", :requested_on)
                                   .map { |public_id, first, last, on| InboxItem.new(kind: :deletion_request, reference: public_id, account: "#{first} #{last}", since: on.in_time_zone) }
      end
    end
  end
end
