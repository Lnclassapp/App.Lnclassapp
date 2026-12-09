# 🧠 DOMAINE · Entities::School::DirectionAlerts
# Rôle : alertes de « À surveiller » de la direction : lesquelles, dans quel ordre, trois noms de classe au plus
# UDR  : accueil-direction-adoption-des-enseignants (§3.5) · une alerte n'existe que si son compte est positif ; D3 : aucun jugement par le taux
module Entities
  module School
    module DirectionAlerts
      # assignments_in_window : devoirs donnés à la classe dans la fenêtre de l'accueil (AdoptionWindow).
      ClassroomFacts = Data.define(:public_id, :name, :level_slug, :students_count, :teachers_count, :assignments_in_window)
      # names : les premiers noms de classe, dans l'ordre reçu ; others : les classes de l'alerte qui ne sont pas nommées ;
      # lead : la première classe de l'alerte (là où le lien mène), nil quand aucune classe n'est en cause.
      Alert = Data.define(:kind, :names, :others, :count, :lead)
      NAMED = 3

      # classrooms : [ClassroomFacts], triées comme les classes (niveau, puis nom). → [Alert], dans l'ordre de la liste.
      def self.call(school_active:, classrooms:)
        [
          inactive(school_active),
          named(:without_teacher, classrooms.select { it.teachers_count.zero? }),
          named(:without_students, classrooms.select { it.students_count.zero? }),
          named(:idle_classrooms, classrooms.select { it.students_count.positive? && it.assignments_in_window.zero? })
        ].compact
      end

      def self.named(kind, classrooms)
        return if classrooms.empty?

        Alert.new(kind:, names: classrooms.first(NAMED).map(&:name), others: [ classrooms.size - NAMED, 0 ].max,
                  count: classrooms.size, lead: classrooms.first)
      end

      # L'établissement non actif se dit seul ; aucune classe n'y est nommée.
      def self.inactive(school_active)
        Alert.new(kind: :inactive, names: [], others: 0, count: 1, lead: nil) unless school_active
      end

      private_class_method :named, :inactive
    end
  end
end
