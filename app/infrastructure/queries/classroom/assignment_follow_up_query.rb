# 🔌 INFRA · Queries::Classroom::AssignmentFollowUpQuery
# Rôle : suivi d'un exercice assigné : faits (remédiation comprise), dont en retard, pas encore faits ; retards et restants nommés
# ADR  : 0026, 0048, 0072, 0079, 0097 (§4.9) · UDR : 0062, 0072, 0109, enseignant §3.8 · après FollowAssignmentPolicy seulement : elle nomme des élèves
module Queries
  module Classroom
    class AssignmentFollowUpQuery
      Counts = Data.define(:done, :late, :pending)
      # assigned_on, done_on : dates locales d'Abidjan.
      # material_shortname : « Maths », la ligne méta du rapport ; material_slug : l'illustration de la matière ;
      # question_count : « 10 questions » (UDR enseignant §3.8).
      Row = Data.define(:id, :public_id, :exercise_public_id, :exercise_title, :material_name, :material_category, :due_on,
                        :assigned_on, :counts, :late_students, :pending_students, :material_shortname, :material_slug,
                        :question_count, :copies)
      # public_id : celui de l'élève, le lien vers sa fiche dans la classe (ADR-0097 §4.9).
      LateStudent = Data.define(:public_id, :display_name, :done_on)
      PendingStudent = Data.define(:public_id, :display_name)
      # CA-24 : la note de la première copie (sur 100, dans l'ordre completed_at, id) et la meilleure, de chaque élève qui a rendu.
      CopyRow = Data.define(:public_id, :display_name, :first_score, :best_score, :copies_count)

      # ADR-0072 §4.1 : une assignation ne porte plus qu'un exercice.
      ASSIGNED_EXERCISE = "exercises.id = classroom_assignments.assignable_id AND classroom_assignments.assignable_type = 'Exercise'".freeze
      EXERCISE = "JOIN exercises ON #{ASSIGNED_EXERCISE} " \
                 "JOIN courses ON courses.id = exercises.course_id " \
                 "JOIN materials ON materials.id = courses.material_id".freeze
      COLUMNS = %w[classroom_assignments.id classroom_assignments.classroom_id classroom_assignments.public_id exercises.public_id
                   exercises.title materials.name materials.category classroom_assignments.due_on
                   classroom_assignments.assigned_at materials.shortname materials.slug].freeze
      QUESTION_COUNT = "(SELECT COUNT(*) FROM questions WHERE questions.exercise_id = exercises.id)".freeze

      # Précontrôle enseignant : existence du devoir actif dans la classe et matière, sans lire les élèves ni les copies.
      # Une ligne présente avec une matière nil permet à la policy de refuser un devoir dont la matière ne se lit pas.
      def access_fields(classroom_public_id:, public_id:)
        active_assignment(classroom_public_id:, public_id:)
          .joins("LEFT JOIN exercises ON #{ASSIGNED_EXERCISE} LEFT JOIN courses ON courses.id = exercises.course_id")
          .pick("classroom_assignments.id", "courses.material_id")
      end

      # → Row | nil (assignation inconnue, archivée, d'une autre classe ou matière devenue différente entre les lectures)
      def call(classroom_public_id:, public_id:, material_id: nil)
        scope = active_assignment(classroom_public_id:, public_id:).joins(EXERCISE)
        scope = scope.where(courses: { material_id: }) if material_id
        id, classroom_id, public_id, exercise_public_id, exercise_title, material_name, material_category, due_on, assigned_at,
          material_shortname, material_slug, question_count = scope.pick(*COLUMNS, Arel.sql(QUESTION_COUNT))
        return if id.nil?

        Row.new(id:, public_id:, exercise_public_id:, exercise_title:, material_name:, material_category:, due_on:,
                assigned_on: assigned_at.in_time_zone.to_date,
                counts: self.class.counts(classroom_id:, assignment_ids: [ id ]).fetch(id),
                late_students: late_students(classroom_id, id, due_on), pending_students: pending_students(classroom_id, id),
                material_shortname:, material_slug:, question_count:, copies: copies(classroom_id, id))
      end

      # { assignment_id => Counts } pour des assignations d'une même classe : deux requêtes, quel que soit leur nombre.
      # Fait : un élève présent avec une session terminée rattachée à l'assignation (ADR-0048), standard ou de remédiation
      # (ADR-0079 §4.1) ; en retard : la date locale de la première, quel que soit son kind, est postérieure à due_on (le
      # jour même est à l'heure) ; sans échéance, jamais en retard.
      def self.counts(classroom_id:, assignment_ids:)
        return {} if assignment_ids.empty?

        present = present_students(classroom_id).count
        handed = Orm::ClassroomAssignment.joins("JOIN (#{first_done(classroom_id, assignment_ids).to_sql}) firsts " \
                                                "ON firsts.assignment_id = classroom_assignments.id")
                                         .group(:id)
                                         .pluck(:id, Arel.sql("COUNT(*)"),
                                                Arel.sql("COUNT(*) FILTER (WHERE firsts.done_on > classroom_assignments.due_on)"))
                                         .to_h { |id, done, late| [ id, [ done, late ] ] }
        assignment_ids.to_h do |id|
          done, late = handed.fetch(id, [ 0, 0 ])
          [ id, Counts.new(done:, late:, pending: present - done) ]
        end
      end

      # Présent : adhésion non quittée, compte non anonymisé (ADR-0072 §4.4).
      def self.present_students(classroom_id)
        Orm::ClassroomStudent.joins(:student).where(classroom_id:, left_at: nil, users: { anonymized_at: nil })
      end

      # Une ligne par élève présent et assignation : la date locale de sa première session rendue (done_on), standard ou de
      # remédiation : une remédiation sur l'exercice assigné, c'est faire cet exercice (ADR-0079 §4.1).
      # Index : index_exercise_sessions_on_classroom_assignment_id (le partiel handed_in ne couvre que kind = 'standard').
      def self.first_done(classroom_id, assignment_ids)
        local_date = "((exercise_sessions.completed_at AT TIME ZONE 'UTC') AT TIME ZONE " \
                     "#{Orm::ExerciseSession.connection.quote(Time.zone.tzinfo.name)})::date"
        Orm::ExerciseSession.where(classroom_assignment_id: assignment_ids, status: "completed",
                                   student_id: present_students(classroom_id).select(:student_id))
                            .group(:classroom_assignment_id, :student_id)
                            .select("exercise_sessions.classroom_assignment_id AS assignment_id", :student_id,
                                    "MIN(#{local_date}) AS done_on")
      end

      private

      def active_assignment(classroom_public_id:, public_id:)
        Orm::ClassroomAssignment.joins(:classroom)
                                .where(public_id:, status: "active", classrooms: { public_id: classroom_public_id })
      end

      def late_students(classroom_id, id, due_on)
        return [] if due_on.nil?

        Orm::User.joins("JOIN (#{self.class.first_done(classroom_id, [ id ]).to_sql}) firsts ON firsts.student_id = users.id")
                 .where("firsts.done_on > ?", due_on).order(:last_name, :first_name, :id)
                 .pluck(:public_id, :first_name, :last_name, "firsts.done_on")
                 .map do |public_id, first_name, last_name, done_on|
                   LateStudent.new(public_id:, display_name: "#{first_name} #{last_name}", done_on:)
                 end
      end

      # Une ligne par élève présent qui a rendu au moins une copie, du nom au prénom ; les copies d'un élève partant, d'ailleurs ou
      # anonymisé ne se lisent pas (present_students, ADR-0072 §4.4).
      def copies(classroom_id, id)
        scores = Orm::ExerciseSession.where(classroom_assignment_id: id, status: "completed",
                                            student_id: self.class.present_students(classroom_id).select(:student_id))
                                     .order(:completed_at, :id).pluck(:student_id, :score_percent).group_by(&:first)
        Orm::User.where(id: scores.keys).order(:last_name, :first_name, :id).pluck(:id, :public_id, :first_name, :last_name)
                 .map do |student_id, public_id, first_name, last_name|
                   percents = scores.fetch(student_id).map(&:last)
                   CopyRow.new(public_id:, display_name: "#{first_name} #{last_name}", first_score: percents.first,
                               best_score: percents.max, copies_count: percents.size)
                 end
      end

      # Présents sans session faite sur l'assignation, une session seulement commencée comprise (ADR-0079 §4.8).
      def pending_students(classroom_id, id)
        Orm::User.where(id: self.class.present_students(classroom_id).select(:student_id))
                 .joins("LEFT JOIN (#{self.class.first_done(classroom_id, [ id ]).to_sql}) firsts ON firsts.student_id = users.id")
                 .where(firsts: { student_id: nil }).order(:last_name, :first_name, :id)
                 .pluck(:public_id, :first_name, :last_name)
                 .map { |public_id, first_name, last_name| PendingStudent.new(public_id:, display_name: "#{first_name} #{last_name}") }
      end
    end
  end
end
