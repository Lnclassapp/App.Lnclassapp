# 🧠 DOMAINE · Entities::Classroom::TeacherToday
# Rôle : « À faire aujourd'hui » de l'accueil enseignant : au plus un geste par classe (relancer, revoir une question, donner le prochain devoir), le plus urgent d'abord
# UDR  : accueil-enseignant-a-faire-aujourd-hui (§3.2) · ADR : 0101 (remédiation) · règle pure ; les seuils sont des constantes réversibles
module Entities
  module Classroom
    module TeacherToday
      KINDS = %i[chase remediate assign_next].freeze
      # Une classe sans devoir actif dont le dernier devoir date de 7 jours ou plus attend le prochain (7 jours aussi chez la direction).
      ASSIGN_NEXT_AFTER_DAYS = 7
      # La question la moins réussie l'est à 50 % au plus, sur au moins 4 réponses.
      REMEDIATE_MAX_RATE = 50
      REMEDIATE_MIN_ANSWERS = 4
      # Un devoir échu depuis plus de 14 jours n'est plus un geste du jour (même fenêtre que l'Historique).
      WINDOW_DAYS = 14

      # Un devoir échu que des élèves présents n'ont pas rendu (le plus ancien de la classe) ; reminded_today : un reminder_sent d'aujourd'hui l'écarte.
      Overdue = Data.define(:assignment_public_id, :title, :due_on, :missing, :reminded_today)
      # Une question du devoir : réponses justes sur réponses, dans la meilleure session de chaque élève présent.
      Question = Data.define(:number, :correct, :answered) do
        def rate
          (correct * 100.0 / answered).round unless answered.zero?
        end
      end
      # Le devoir échu le plus récent ; exercise : un exercice de remédiation publié existe (ClassRemediation.pick) ;
      # viewed_after_due : l'enseignant a ouvert le suivi de ce devoir après son échéance (followup_viewed).
      Remediation = Data.define(:assignment_public_id, :due_on, :questions, :exercise, :viewed_after_due)
      # Ce que l'infrastructure lit d'une classe ; level_slug et series_slug mènent au catalogue du niveau.
      Facts = Data.define(:public_id, :name, :level_short, :level_slug, :series_slug, :present, :active_assignments, :last_assigned_on,
                          :overdue, :remediation)
      # count : élèves à relancer (chase), élèves qui se trompent (remediate), jours depuis le dernier devoir (assign_next) ;
      # answered, question_number : la question à revoir ; assignment_* et due_on : le devoir visé (chase, remediate).
      Gesture = Data.define(:kind, :classroom_public_id, :classroom_name, :level_short, :level_slug, :series_slug, :count, :assignment_public_id,
                            :assignment_title, :due_on, :question_number, :answered)

      # → [Gesture] : un par classe au plus, trié par genre, puis par ampleur décroissante, puis dans l'ordre reçu.
      def self.gestures(classrooms:, today:)
        found = classrooms.filter_map { gesture(it, today) }
        found.each_with_index.sort_by { |gesture, index| [ KINDS.index(gesture.kind), -gesture.count, index ] }.map(&:first)
      end

      # Le premier genre vrai ; chase écartée (relancée, hors fenêtre) laisse sa place aux suivants.
      def self.gesture(facts, today)
        chase(facts, today) || remediate(facts, today) || assign_next(facts, today)
      end
      private_class_method :gesture

      def self.chase(facts, today)
        overdue = facts.overdue
        return if overdue.nil? || overdue.reminded_today || !overdue.missing.positive? || stale?(overdue.due_on, today)

        build(:chase, facts, overdue.missing, assignment_public_id: overdue.assignment_public_id, assignment_title: overdue.title, due_on: overdue.due_on)
      end
      private_class_method :chase

      def self.remediate(facts, today)
        remediation = facts.remediation
        return if remediation.nil? || !remediation.exercise || remediation.viewed_after_due || stale?(remediation.due_on, today)

        weakest = remediation.questions.min_by { [ it.rate || 101, it.number ] }
        return unless weakest&.rate && weakest.rate <= REMEDIATE_MAX_RATE && weakest.answered >= REMEDIATE_MIN_ANSWERS

        build(:remediate, facts, weakest.answered - weakest.correct, assignment_public_id: remediation.assignment_public_id, due_on: remediation.due_on,
                                                                      question_number: weakest.number, answered: weakest.answered)
      end
      private_class_method :remediate

      def self.assign_next(facts, today)
        return unless facts.present.positive? && facts.active_assignments.zero? && facts.last_assigned_on

        days = (today - facts.last_assigned_on).to_i
        build(:assign_next, facts, days) if days >= ASSIGN_NEXT_AFTER_DAYS
      end
      private_class_method :assign_next

      def self.stale?(due_on, today) = (today - due_on).to_i > WINDOW_DAYS
      private_class_method :stale?

      def self.build(kind, facts, count, **rest)
        Gesture.new(kind:, classroom_public_id: facts.public_id, classroom_name: facts.name, level_short: facts.level_short, level_slug: facts.level_slug,
                    series_slug: facts.series_slug, count:, assignment_public_id: nil, assignment_title: nil, due_on: nil, question_number: nil,
                    answered: nil, **rest)
      end
      private_class_method :build
    end
  end
end
