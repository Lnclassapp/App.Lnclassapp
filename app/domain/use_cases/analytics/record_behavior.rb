# 🧠 DOMAINE · UseCases::Analytics::RecordBehavior
# Rôle : écrit les faits de comportement du lot E5 (correction_opened, help_requested, feature_interest, empty_state_seen, offline_copy_downloaded, study_room_joined) sur le compte de l'acteur, valeurs fermées ; une valeur libre est refusée sans écriture
# ADR  : ADR-XXXX-evenements-d-usage-v2 (§4.2 : tous les rôles, élèves compris ; §4.3 ; revue de sécurité du Lot 0 : les valeurs de propriétés se valident ici) · appelé par le contrôleur après l'autorisation ; RecordBehaviorPolicy : un compte connecté
module UseCases
  module Analytics
    class RecordBehavior
      MEDALS = Entities::Assessment::Grading::BADGE_ORDER.map(&:to_s).freeze
      # Écrans d'où l'on demande de l'aide (nom de route fermé, jamais un chemin d'URL) ; `other` pour un écran sans nom propre.
      HELP_SCREENS = %w[student_home student_classroom lesson exercise exercise_result study_room teacher_home school_admin_home team_home account other].freeze
      # Écrans vides mesurés : « Ma classe » sans devoir, sans notion à revoir, sans cours ni exercice traité.
      EMPTY_SCREENS = %w[student_classroom].freeze

      # event_log : Ports::Analytics::EventLogPort ; policy : Policies::Analytics::RecordBehaviorPolicy ; clock : répond à #now.
      def initialize(event_log:, policy:, clock:)
        @event_log = event_log
        @policy = policy
        @clock = clock
      end

      # Ouverture du corrigé de sa propre copie : l'élève seul, une fois par copie. medal : bronze, silver, gold, diamond ou nil.
      # → Result(true) | :forbidden (pas un élève) | :invalid (médaille ou exercice hors liste)
      def correction_opened(actor:, session_public_id:, exercise_id:, medal:, classroom_id: nil)
        denied = refusal(actor, student: true)
        return denied if denied
        return invalid(:medal) unless medal.nil? || MEDALS.include?(medal)
        return invalid(:exercise_id) unless exercise_id.is_a?(Integer)

        write("correction_opened", actor, { exercise_id:, medal: }, "corr:#{session_public_id}", classroom_id:)
      end

      # « Besoin d'aide ? » : tous les rôles ; chaque demande compte (pas de clé d'unicité). screen : HELP_SCREENS.
      def help_requested(actor:, screen:)
        denied = refusal(actor)
        return denied if denied
        return invalid(:screen) unless HELP_SCREENS.include?(screen)

        write("help_requested", actor, { screen: }, nil)
      end

      # Intérêt pour une porte « Bientôt disponible » : une fois par compte et par porte. feature : Entities::Analytics::Door::ALL.
      def feature_interest(actor:, feature:)
        denied = refusal(actor)
        return denied if denied
        return invalid(:feature) unless Entities::Analytics::Door.valid?(feature)

        write("feature_interest", actor, { feature: }, "interest:#{actor.user_id}:#{feature}")
      end

      # Écran vide servi : une fois par compte, écran et jour. screen : EMPTY_SCREENS.
      def empty_state_seen(actor:, screen:)
        denied = refusal(actor)
        return denied if denied
        return invalid(:screen) unless EMPTY_SCREENS.include?(screen)

        write("empty_state_seen", actor, { screen: }, "empty:#{actor.user_id}:#{screen}:#{today}")
      end

      # Paquet de corrigé remis pour une copie hors ligne : l'élève seul, une fois par exercice et par jour.
      def offline_copy_downloaded(actor:, exercise_id:)
        denied = refusal(actor, student: true)
        return denied if denied
        return invalid(:exercise_id) unless exercise_id.is_a?(Integer)

        write("offline_copy_downloaded", actor, { exercise_id: }, "offdl:#{actor.user_id}:#{exercise_id}:#{today}")
      end

      # Un élève entre dans une salle de révision : une fois par salle et par membre. kind : StudyRoomFact::KINDS ; size : membres, au moins 1.
      def study_room_joined(actor:, room_id:, kind:, size:)
        denied = refusal(actor, student: true)
        return denied if denied
        return invalid(:kind) unless Entities::Analytics::StudyRoomFact::KINDS.include?(kind)
        return invalid(:size) unless size.is_a?(Integer) && size >= 1

        @event_log.record(event: Entities::Analytics::StudyRoomFact.event(
          name: "study_room_joined", user_id: actor.user_id, school_id: actor.school_id, kind:, size:, at: @clock.now,
          dedup_key: "srjoin:#{kind}:#{room_id}:#{actor.user_id}"
        ))
        Shared::Result.success(true)
      end

      private

      # → Result d'échec, ou nil si l'acteur peut écrire ce fait.
      def refusal(actor, student: false)
        allowed = @policy.call(actor:)
        return allowed if allowed.failure?

        Shared::Result.failure(:forbidden) if student && !actor.student?
      end

      def invalid(field) = Shared::Result.failure(:invalid, errors: { field => [ :inclusion ] })

      def today = @clock.now.utc.to_date.iso8601

      # Le résultat du journal n'est pas une erreur : un échec est déjà signalé par l'adaptateur, le geste continue.
      def write(name, actor, properties, dedup_key, classroom_id: nil)
        @event_log.record(event: Entities::Analytics::Event.new(
          name:, user_id: actor.user_id, role: actor.role.to_s, school_id: actor.school_id, classroom_id:, occurred_at: @clock.now,
          dedup_key:, properties:
        ))
        Shared::Result.success(true)
      end
    end
  end
end
