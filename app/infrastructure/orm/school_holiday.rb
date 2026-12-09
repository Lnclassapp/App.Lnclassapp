# 🔌 INFRA · Orm::SchoolHoliday
# Rôle : table school_holidays, les vacances scolaires saisies par l'équipe dans le référentiel
# ADR  : XXXX (événements d'usage v2) §4.3.5
module Orm
  class SchoolHoliday < ApplicationRecord
    include HasPublicId

    self.table_name = "school_holidays"
  end
end
