# 🔌 INFRA · Orm::AnalyticsStudentFact
# Rôle : table analytics_student_facts, un agrégat par élève inscrit (réécrit par le rollup, jamais à la main)
# ADR  : XXXX (journal d'événements) §4.6
module Orm
  class AnalyticsStudentFact < ApplicationRecord
    self.table_name = "analytics_student_facts"
  end
end
