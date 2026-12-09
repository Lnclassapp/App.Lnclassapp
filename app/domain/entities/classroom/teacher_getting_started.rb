# 🧠 DOMAINE · Entities::Classroom::TeacherGettingStarted
# Rôle : la liste de démarrage d'un nouvel enseignant (quatre étapes) : ce qui est fait, ce qui reste, quand elle disparaît, quand l'invite « Installer » peut paraître
# UDR  : accueil-enseignant-a-faire-aujourd-hui (§3.3) · les étapes sont celles de l'entonnoir enseignant du Cockpit ; état calculé des faits, aucun drapeau
module Entities
  module Classroom
    module TeacherGettingStarted
      STEPS = %i[classrooms share students assignment].freeze
      STUDENTS_GOAL = 5

      # classrooms : classes déclarées ; link_shared : un class_link_shared de l'enseignant (tout canal) ; students : élèves présents distincts de
      # toutes ses classes ; first_assignment : un premier devoir donné ; active_class : 5 élèves distincts ont terminé un exercice dans une même classe ;
      # first_classroom_public_id : la classe où se partage le lien (nil sans classe).
      Facts = Data.define(:classrooms, :link_shared, :students, :first_assignment, :active_class, :first_classroom_public_id)
      # progress : élèves inscrits, bornés à l'objectif (étape « students » seulement).
      Step = Data.define(:key, :done, :progress)

      def self.steps(facts)
        [ Step.new(key: :classrooms, done: facts.classrooms.positive?, progress: nil),
          Step.new(key: :share, done: facts.link_shared, progress: nil),
          Step.new(key: :students, done: facts.students >= STUDENTS_GOAL, progress: [ facts.students, STUDENTS_GOAL ].min),
          Step.new(key: :assignment, done: facts.first_assignment, progress: nil) ]
      end

      def self.done_count(facts) = steps(facts).count(&:done)

      # Tant que l'enseignant n'a donné aucun devoir, quelles que soient les étapes 2 et 3.
      def self.visible?(facts) = !facts.first_assignment

      # Jamais pendant le démarrage : après la première classe active, la liste disparue.
      def self.install_invite?(facts) = facts.active_class && !visible?(facts)
    end
  end
end
