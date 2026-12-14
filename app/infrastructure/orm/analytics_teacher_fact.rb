# 🔌 INFRA · Orm::AnalyticsTeacherFact
# Rôle : table analytics_teacher_facts, un fait par enseignant (jour d'inscription, jours actifs relatifs) ; réécrite par le cumul nocturne, effacée avec le compte
# ADR  : XXXX (agrégat d'activité quotidienne) §4.2
module Orm
  class AnalyticsTeacherFact < ApplicationRecord
    self.table_name = "analytics_teacher_facts"
  end
end
