# 🔌 INFRA · Queries::Catalog::StudentRevisionSheetsQuery
# Rôle : liste paginée des leçons de l'élève qui ont au moins une notion publiée avec une fiche.
# ADR : 0152, 0035, 0116 · UDR : 0191
module Queries
  module Catalog
    class StudentRevisionSheetsQuery
      Row = Data.define(:slug, :name, :level_name, :series_name, :material_name)
      Page = Data.define(:rows, :page, :pages)

      def call(audience:, page:)
        with_sheet = Orm::Essential.where(status: "published").where.not(sheet: {}).select(:course_id)
        scope = Orm::Course.joins(:level, :material).left_joins(:series)
                           .merge(AudienceFilter.courses(audience)).where(status: "published", id: with_sheet)
        per_page = CourseCatalogQuery::PER_PAGE
        pages = [ scope.count.fdiv(per_page).ceil, 1 ].max
        number = page.to_s.to_i.clamp(1, pages)
        rows = scope.order(*CourseCatalogQuery::PROGRAM_ORDER).offset((number - 1) * per_page).limit(per_page)
                    .pluck("courses.slug", "courses.name", "levels.name", "series.name", "materials.name")

        Page.new(rows: rows.map { Row.new(*it) }, page: number, pages:)
      end
    end
  end
end
