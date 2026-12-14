# 🔌 INFRA · Repositories::Analytics::UsageDataEraser
# Rôle : efface les lignes du journal d'événements, des agrégats, du temps passé et du suivi d'entretien par utilisateur d'un compte supprimé ; adaptateur unique de son port
# ADR  : 0151, XXXX (événements d'usage v2) §5
module Repositories
  module Analytics
    class UsageDataEraser
      include Ports::Analytics::UsageDataEraserPort

      def erase_for(user_id:)
        Orm::AnalyticsEvent.where(user_id:).delete_all
        Orm::AnalyticsWeeklyActive.where(user_id:).delete_all
        Orm::AnalyticsStudentFact.where(user_id:).delete_all
        Orm::AnalyticsTeacherFact.where(user_id:).delete_all
        Orm::AnalyticsDailyPresence.where(user_id:).delete_all
        Orm::AnalyticsUserInterview.where(user_id:).delete_all
        true
      end
    end
  end
end
