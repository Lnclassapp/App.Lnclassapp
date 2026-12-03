# 🔌 INFRA · Repositories::Identity::UserRepository
# Rôle : lit et modifie les comptes, vérifie le PIN par bcrypt en temps constant, construit l'acteur, anonymise un compte
# ADR  : 0026, 0028, 0036, 0050, 0055, 0065, 0077, 0082, 0084, 0092, 0094, 0096, chargement-automatique-des-lecons-hors-production, attribution-premier-contact
module Repositories
  module Identity
    class UserRepository
      include Ports::Identity::UserRepositoryPort

      TAKEN = { contact: [ :taken ] }.freeze

      def find(id:) = map(Orm::User.find_by(id:))
      def find_by_public_id(public_id:) = map(Orm::User.find_by(public_id:))
      def find_by_contact(contact:) = map(Orm::User.find_by(contact:))

      # authenticate_by hache un PIN factice quand le numéro est inconnu : même durée dans les deux cas.
      # Une direction archivée reçoit le refus d'un mauvais PIN : le compte n'est pas révélé (ADR-0077 §4.2).
      def authenticate(contact:, pin:)
        user = Orm::User.authenticate_by(contact:, pin:)
        map(user) unless user && archived_school_admin?(user)
      end

      def update_pin(user_id:, pin:)
        Orm::User.find(user_id).update!(pin:)
        true
      end

      def update_name(user_id:, first_name:, last_name:)
        Orm::User.find(user_id).update!(first_name:, last_name:)
        true
      end

      # Point de sauvegarde : l'index unique refusé n'invalide pas la transaction du use case.
      def update_contact(user_id:, contact:)
        Orm::User.transaction(requires_new: true) { Orm::User.find(user_id).update!(contact:) }
        ::Shared::Result.success
      rescue ActiveRecord::RecordNotUnique
        ::Shared::Result.failure(:conflict, errors: TAKEN)
      end

      # ADR-0082 §4.3, ADR-0084 §4.6 : une colonne par canal d'ouverture.
      APP_OPENED_COLUMNS = { pwa: :app_opened_at, android: :android_opened_at }.freeze

      # Le secret aléatoire n'est ni rendu ni journalisé : plus personne ne connaît le PIN du compte. Aucune trace d'usage
      # n'est gardée (ADR-0036) : les heures de dernière ouverture depuis les apps sont oubliées (ADR-0082 §4.3, ADR-0084).
      def anonymize(user_id:, first_name:, last_name:, at:)
        Orm::User.find(user_id).update!(first_name:, last_name:, contact: nil, pin: SecureRandom.base58(32), anonymized_at: at,
                                        **APP_OPENED_COLUMNS.values.index_with(nil))
        true
      end

      # Une seule colonne, celle du canal, sans toucher updated_at (ce n'est pas une modification du compte).
      def mark_app_opened(user_id:, at:, channel: :pwa)
        Orm::User.where(id: user_id).update_all(APP_OPENED_COLUMNS.fetch(channel) => at)
        true
      end

      # Écrite une fois : la condition « origin_source IS NULL » protège une origine déjà posée ; updated_at n'est pas touché.
      def record_origin(user_id:, source:, campaign:, visitor_id:, seen_at:)
        Orm::User.where(id: user_id, origin_source: nil)
                 .update_all(origin_source: source, origin_campaign: campaign, origin_visitor_id: visitor_id, origin_seen_at: seen_at)
        true
      end

      # Un compte anonymisé n'agit plus : nil, comme un visiteur (ADR-0096 §4.1).
      def actor_for(user_id:, current_school_id: nil)
        user = Orm::User.find(user_id)
        return if user.anonymized_at

        school_id, staff_position = school_of(user, current_school_id)
        Entities::Identity::Actor.new(user_id:, role: user.role.to_sym, team_role: user.team_role, school_id:, staff_position:)
      end

      def oldest_active_team_actor
        id = Orm::User.where(role: "team", anonymized_at: nil).order(:created_at, :id).pick(:id)
        id && actor_for(user_id: id)
      end

      private

      # Le rattachement actif d'une direction (ADR-0065) et sa fonction (ADR-0092), en une requête : archivée, elle n'en a
      # aucun et une session survivante la mène à l'écran d'attente (ADR-0077 §4.2). L'établissement courant d'un enseignant
      # s'il y est encore rattaché, sinon son principal, en une requête (ADR-0094 §4.2). → [school_id, staff_position]
      def school_of(user, current_school_id)
        return Orm::SchoolStaff.active.where(user_id: user.id).pick(:school_id, :position) || [] if user.role == "school_admin"

        [ Orm::TeacherSchool.where(teacher_id: user.id).current_or_primary(current_school_id).pick(:school_id), nil ]
      end

      def archived_school_admin?(user)
        user.role == "school_admin" && Orm::SchoolStaff.where(user_id: user.id).where.not(archived_at: nil).exists?
      end

      def map(record)
        return if record.nil?

        Entities::Identity::User.new(
          id: record.id, public_id: record.public_id, last_name: record.last_name, first_name: record.first_name,
          contact: record.contact, gender: record.gender, role: record.role, team_role: record.team_role,
          anonymized_at: record.anonymized_at
        )
      end
    end
  end
end
