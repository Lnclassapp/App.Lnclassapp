# 🔌 INFRA · Queries::Classroom::TeacherGettingStartedQuery
# Rôle : les faits de la liste de démarrage de l'accueil enseignant : classes déclarées, lien partagé, élèves inscrits, premier devoir, première classe active
# ADR  : 0041, 0072 (§4.4), ADR-XXXX-evenements-d-usage-v2 · UDR : accueil-enseignant-a-faire-aujourd-hui (§3.3, §3.8) · lit les événements existants, n'en écrit aucun ; au plus 5 requêtes
module Queries
  module Classroom
    class TeacherGettingStartedQuery
      Start = Entities::Classroom::TeacherGettingStarted
      # Classe active : 5 élèves distincts ont terminé un exercice dans une même classe (définition du Cockpit, CockpitRules).
      ACTIVE_CLASS_LEARNERS = Entities::Analytics::CockpitRules::ACTIVE_CLASS_MIN_LEARNERS

      # school_id : l'établissement courant (ADR-0094 §4.6) ; today : fixe l'année scolaire (ADR-0041).
      # → Entities::Classroom::TeacherGettingStarted::Facts
      def call(teacher_id:, school_id:, today: Date.current)
        classrooms = Orm::Classroom.joins(:teacher_classrooms)
                                   .where(teacher_classrooms: { teacher_id: }, school_id:, status: "active",
                                          school_year: Entities::Classroom::SchoolYear.current(today))
                                   .order(:id).pluck(:id, :public_id)
        ids = classrooms.map(&:first)
        events = own_events(teacher_id)
        Start::Facts.new(classrooms: ids.size, link_shared: events.include?("class_link_shared"), students: students(ids),
                         first_assignment: first_assignment?(teacher_id, events), active_class: active_class?(ids),
                         first_classroom_public_id: classrooms.first&.last)
      end

      private

      # Les noms des événements de l'enseignant qui comptent pour la liste, en une requête.
      def own_events(teacher_id)
        Orm::AnalyticsEvent.where(user_id: teacher_id, name: %w[class_link_shared assignment_created]).distinct.pluck(:name)
      end

      # L'événement, puis les devoirs donnés avant qu'ils soient journalisés.
      def first_assignment?(teacher_id, events)
        events.include?("assignment_created") || Orm::ClassroomAssignment.where(assigned_by_id: teacher_id).exists?
      end

      # Présents : adhésion non quittée, compte non anonymisé (ADR-0072 §4.4) ; un élève de deux classes compte une fois.
      def students(classroom_ids)
        return 0 if classroom_ids.empty?

        Orm::ClassroomStudent.joins(:student).where(classroom_id: classroom_ids, left_at: nil, users: { anonymized_at: nil }).distinct.count(:student_id)
      end

      def active_class?(classroom_ids)
        return false if classroom_ids.empty?

        Orm::AnalyticsEvent.where(name: "exercise_completed", role: "student", classroom_id: classroom_ids).where.not(user_id: nil)
                           .group(:classroom_id).having("COUNT(DISTINCT user_id) >= ?", ACTIVE_CLASS_LEARNERS).pluck(:classroom_id).any?
      end
    end
  end
end
