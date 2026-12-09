# 🧠 DOMAINE · Entities::School::TeacherAdoption
# Rôle : adoption des enseignants d'un établissement : qui a donné un devoir dans la fenêtre, et qui appelle un geste de la direction
# UDR  : accueil-direction-adoption-des-enseignants (§3.2) · « adopté » = au moins un devoir donné dans la fenêtre (PRD §2)
module Entities
  module School
    module TeacherAdoption
      # last_assignment_on : le dernier devoir donné dans cet établissement, jamais nil s'il y en a eu un ; joined_on : son
      # rattachement ; classrooms_count : ses classes actives de l'année dans cet établissement ; material : libellé ou nil.
      Teacher = Data.define(:public_id, :first_name, :name, :material, :classrooms_count, :last_assignment_on, :joined_on)
      # unit : :weeks, :months ou :never (count nil) ; jamais des jours.
      Gap = Data.define(:unit, :count)
      # kind : :inactive (une classe, aucun devoir dans la fenêtre) ou :without_classroom ; gap : nil pour ce second genre.
      Nudge = Data.define(:kind, :teacher, :gap)
      Result = Data.define(:total, :adopted, :nudges)

      MONTHS_FROM = 60
      MONTH = 30

      # teachers : [Teacher] ; window : AdoptionWindow::Window. → Result, les gestes dans l'ordre de la carte : les inactifs, puis
      # les sans-classe, le plus ancien d'abord (un enseignant qui n'a jamais donné de devoir est le plus ancien).
      def self.call(teachers:, window:)
        adopted, others = teachers.partition { adopted?(it, window.current) }
        inactive = others.select { it.classrooms_count.positive? }.sort_by { [ it.last_assignment_on || Date.new(0), it.name ] }
        without = others.select { it.classrooms_count.zero? }.sort_by { [ it.joined_on, it.name ] }
        nudges = inactive.map { Nudge.new(kind: :inactive, teacher: it, gap: gap(it.last_assignment_on, window.current.to)) } +
                 without.map { Nudge.new(kind: :without_classroom, teacher: it, gap: nil) }
        Result.new(total: teachers.size, adopted: adopted.size, nudges:)
      end

      def self.adopted?(teacher, span) = !teacher.last_assignment_on.nil? && span.cover?(teacher.last_assignment_on)

      def self.gap(last, today)
        return Gap.new(unit: :never, count: nil) if last.nil?

        days = (today - last).to_i
        days < MONTHS_FROM ? Gap.new(unit: :weeks, count: [ days / AdoptionWindow::DAYS, 1 ].max) : Gap.new(unit: :months, count: days / MONTH)
      end

      private_class_method :adopted?, :gap
    end
  end
end
