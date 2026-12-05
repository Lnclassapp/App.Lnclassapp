# 🌐 UI · Classroom::ClassroomScreenHelper — traduit les lignes de la page d'une classe en réglages de shared/screens/_row
# Rôle : une ligne de devoir (titre, « type · pour <date> » + « N en retard », « 10/40 faits ») et une ligne d'élève ; le partial _row les rend
# ADR  : 0072 · UDR : classe-enseignant-wave §3.2, §3.5, 0173 §3 · le domaine ne connaît pas la ligne : elle ne lit que des lignes de queries
module Classroom
  module ClassroomScreenHelper
    # row : ClassroomOverviewQuery::AssignmentRow. Sans droit de suivi (counts nil) : ni lien, ni valeur, ni retard. → Hash des locals de _row
    def classroom_assignment_row(row, classroom_public_id:)
      card = exercise_card_for_assignment(row, classroom_public_id:)
      pending = row.counts&.pending.to_i
      late = pending.positive? && row.due_on.present? && row.due_on < Time.zone.today
      illustration = subject_illustration(row.material_slug)
      { id: card.dom_id, title: card.title, href: card.href, detail: assignment_detail(card, row, late ? pending : nil),
        icon: image_tag(illustration.path, alt: "", class: "size-7", loading: "lazy"), tint: illustration.tint,
        trailing: (assignment_progress(*card.progress) if card.progress) }
    end

    # row : ClassroomOverviewQuery::StudentRow. L'état seul à droite ; sans exercice assigné, rien. → Hash des locals de _row
    def classroom_student_row(row, classroom_public_id:)
      { id: "student_#{row.public_id}", title: row.display_name, href: classroom_student_path(classroom_public_id, row.public_id),
        icon: ui_avatar(row.display_name, src: account_photo_src(row.public_id, row.photo_version), size: :md), tint: "bg-transparent",
        detail: (t("classroom.classrooms.roster.late_detail", count: row.late_count) if row.late_count.positive?),
        trailing: student_state(row), link_data: { turbo_frame: "_top" } }
    end

    private

    # « Fixation · pour mar. 29 sept. » ; la date reste absolue (une capture reste juste le lendemain).
    def assignment_detail(card, row, late_count)
      due = due_for_teacher(row.due_on).sub(/\A./, &:downcase)
      late = ui_badge(t("assessment.comprehension.progress.late", count: late_count), tone: :warning, size: :sm) if late_count
      safe_join([ "#{card.type_label} · #{due}", late ].compact, " ")
    end

    # « 10/40 » en gras, « faits » dessous.
    def assignment_progress(done, total)
      tag.span(class: "block text-right") do
        safe_join([ tag.span("#{done}/#{total}", class: "block text-base font-medium text-ink tabular-nums"),
                    tag.span(t("classroom.classrooms.assignments.done_caption"), class: "block text-xs text-mute") ])
      end
    end

    def student_state(row)
      return if row.assigned_count.zero?
      return ui_badge(t("classroom.classrooms.roster.state_late"), tone: :warning, dot: true, size: :sm) if row.late_count.positive?

      tag.span(t("classroom.classrooms.roster.state_up_to_date"), class: "text-sm text-mute")
    end
  end
end
