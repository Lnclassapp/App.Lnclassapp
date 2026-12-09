# 🔌 INFRA · Repositories::Classroom::TeacherGuidanceReadRepository
# Rôle : adaptateur unique de TeacherGuidanceReadPort : lit les faits (requêtes) puis laisse le domaine décider des gestes
# ADR  : 0026 · UDR : accueil-enseignant-a-faire-aujourd-hui (§3.2, §3.3)
module Repositories
  module Classroom
    class TeacherGuidanceReadRepository
      include Ports::Classroom::TeacherGuidanceReadPort

      def initialize(today_query: Queries::Classroom::TeacherTodayQuery.new, start_query: Queries::Classroom::TeacherGettingStartedQuery.new)
        @today_query = today_query
        @start_query = start_query
      end

      def today(teacher_id:, school_id:, today:)
        facts = @today_query.call(teacher_id:, school_id:, today:)
        Entities::Classroom::TeacherToday.gestures(classrooms: facts, today:)
      end

      def getting_started(teacher_id:, school_id:, today:) = @start_query.call(teacher_id:, school_id:, today:)
    end
  end
end
