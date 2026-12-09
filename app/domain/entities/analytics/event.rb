# 🧠 DOMAINE · Entities::Analytics::Event
# Rôle : fait d'usage du journal analytics_events ; valide nom, rôle, clé et propriétés (valeurs scalaires, 1 Ko, interdits)
# ADR  : XXXX (journal d'événements), ADR-XXXX-evenements-d-usage-v2 (consultations, relances, partages, adhésions, abandons ; vague 2 : correctifs, salles, annonces, hors ligne, aide)
module Entities
  module Analytics
    class Event
      ROLES = %w[student teacher school_admin team].freeze
      MAX_PROPERTIES_BYTES = 1024
      MAX_DEDUP_KEY = 80

      # Nom → propriétés autorisées (ADR §4.3). Fermé : un nouveau fait demande une décision et une migration du CHECK.
      REVISION_CONTEXT = %w[campaign_id notion_id journey_id source campaign publication].freeze
      REVISION_EVENTS = %w[revision_sheet_opened notion_practice_started notion_practice_completed revision_contact_submitted
                           revision_pdf_requested whatsapp_group_clicked].freeze
      STUDY_ROOM_PROPERTIES = %w[kind size].freeze
      ANNOUNCEMENT_PROPERTIES = %w[audience has_audio].freeze
      ALLOWED_PROPERTIES = {
        "visit_landed" => %w[page] + REVISION_CONTEXT,
        "signup_started" => %w[source flow],
        "signup_completed" => %w[source campaign flow],
        "classroom_joined" => %w[source],
        "login_succeeded" => %w[kind],
        "lesson_read" => %w[course_id level],
        "exercise_started" => %w[exercise_id assigned kind],
        "exercise_completed" => %w[exercise_id medal score duration_s assigned],
        "class_created" => %w[level],
        "assignment_created" => %w[exercises],
        "active_day" => [],
        "app_opened" => %w[channel],
        "pwa_installed" => %w[platform],
        "push_sent" => %w[motive],
        "push_opened" => %w[motive],
        "share_clicked" => %w[channel],
        "invite_opened" => %w[kind],
        "referral_signup" => %w[source inviter_role],
        "card_activated" => %w[price_xof],
        "card_cancelled" => %w[price_xof],
        "remittance_recorded" => %w[amount_xof],
        "revision_sheet_opened" => REVISION_CONTEXT,
        "notion_practice_started" => REVISION_CONTEXT + %w[attempt_id],
        "notion_practice_completed" => REVISION_CONTEXT + %w[attempt_id],
        "revision_contact_submitted" => REVISION_CONTEXT,
        "revision_pdf_requested" => REVISION_CONTEXT,
        "whatsapp_group_clicked" => REVISION_CONTEXT + %w[placement destination_id],
        # ADR-XXXX-evenements-d-usage-v2 §4.1 (vague 1) : jamais d'URL de destination, de nom d'élève ni de texte saisi.
        "followup_viewed" => %w[object assignment_id],
        "reminder_sent" => %w[assignment_id count channel],
        "class_link_shared" => %w[channel kind],
        "school_joined" => %w[via],
        "exercise_abandoned" => %w[exercise_id answered assigned],
        # ADR-XXXX-evenements-d-usage-v2 §4.2 (vague 2) : propriétés de docs/chantiers/pilotage-produit/evenements.md §3, élèves compris.
        "correction_opened" => %w[exercise_id medal],
        "remediation_assigned" => %w[exercise_id classroom_id],
        "study_room_created" => STUDY_ROOM_PROPERTIES,
        "study_room_joined" => STUDY_ROOM_PROPERTIES,
        "study_room_session_completed" => STUDY_ROOM_PROPERTIES,
        "study_room_reported" => STUDY_ROOM_PROPERTIES,
        "announcement_published" => ANNOUNCEMENT_PROPERTIES,
        "announcement_viewed" => ANNOUNCEMENT_PROPERTIES,
        "offline_copy_downloaded" => %w[exercise_id],
        "offline_copy_synced" => %w[exercise_id],
        "push_opted_out" => %w[motive],
        "pin_reset_requested" => %w[channel],
        "pin_reset_completed" => %w[channel],
        "help_requested" => %w[screen],
        "feature_interest" => %w[feature],
        "empty_state_seen" => %w[screen]
      }.each_value(&:freeze).freeze

      NAMES = ALLOWED_PROPERTIES.keys.freeze
      # Jamais dans le journal : identité, contact, code, réseau, texte d'élève.
      FORBIDDEN_PROPERTIES = %w[phone number name first_name last_name email code card_code invitation_code pin ip ip_address
                                user_agent answer text].freeze

      attr_reader :name, :user_id, :visitor_id, :role, :school_id, :classroom_id, :occurred_at, :occurred_on, :properties,
                  :dedup_key, :backfilled

      def self.active_day(user_id:, role:, school_id:, at:, classroom_id: nil)
        new(name: "active_day", user_id:, role:, school_id:, classroom_id:, occurred_at: at,
            dedup_key: "active:#{user_id}:#{at.utc.to_date.iso8601}")
      end

      # ADR-XXXX-evenements-d-usage-v2 §4.1 : un partage de lien (classe ou établissement), une fois par canal et par jour.
      def self.link_shared(user_id:, role:, school_id:, kind:, channel:, at:, classroom_id: nil)
        new(name: "class_link_shared", user_id:, role:, school_id:, classroom_id:, occurred_at: at,
            dedup_key: "share:#{user_id}:#{kind}:#{channel}:#{at.utc.to_date.iso8601}", properties: { kind:, channel: })
      end

      def initialize(name:, occurred_at:, user_id: nil, visitor_id: nil, role: nil, school_id: nil, classroom_id: nil,
                     properties: {}, dedup_key: nil, backfilled: false)
        raise ArgumentError, "événement analytics inconnu : #{name.inspect}" unless NAMES.include?(name)
        raise ArgumentError, "occurred_at doit être une date et heure : #{occurred_at.inspect}" unless occurred_at.respond_to?(:utc)
        raise ArgumentError, "rôle analytics inconnu : #{role.inspect}" unless role.nil? || ROLES.include?(role)
        raise ArgumentError, "dedup_key de plus de #{MAX_DEDUP_KEY} caractères" if dedup_key && dedup_key.length > MAX_DEDUP_KEY

        @name = name
        @user_id = user_id
        @visitor_id = visitor_id
        @role = role
        @school_id = school_id
        @classroom_id = classroom_id
        @occurred_at = occurred_at
        @occurred_on = occurred_at.utc.to_date # Abidjan = UTC+0, sans heure d'été
        @properties = validated(properties)
        @dedup_key = dedup_key
        @backfilled = backfilled ? true : false
        freeze
      end

      private

      def validated(properties)
        hash = properties.to_h.transform_keys(&:to_s)
        forbidden = hash.keys & FORBIDDEN_PROPERTIES
        raise ArgumentError, "propriété interdite dans #{name} : #{forbidden.join(', ')}" if forbidden.any?

        unknown = hash.keys - ALLOWED_PROPERTIES.fetch(name)
        raise ArgumentError, "propriété non autorisée pour #{name} : #{unknown.join(', ')}" if unknown.any?

        hash.each do |key, value|
          raise ArgumentError, "valeur non scalaire pour #{key} dans #{name}" unless scalar?(value)
        end
        raise ArgumentError, "propriétés de #{name} au-delà de #{MAX_PROPERTIES_BYTES} octets" if hash.to_json.bytesize > MAX_PROPERTIES_BYTES

        hash.freeze
      end

      def scalar?(value) = value.nil? || value == true || value == false || value.is_a?(String) || value.is_a?(Numeric)
    end
  end
end
