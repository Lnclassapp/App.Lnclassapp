# 🌐 DELIVERY · Catalog::RevisionSheetsController
# Rôle : ouvre depuis « Plus » les fiches standard de l'élève, selon son audience dans le catalogue.
# ADR : 0152, 0035 · UDR : 0191, 0181
module Catalog
  class RevisionSheetsController < AuthenticatedController
    include ReadsOwnLevel

    allow_roles :student

    def index
      @sheets = Queries::Catalog::StudentRevisionSheetsQuery.new.call(audience: student_audience, page: params[:page])
    end
  end
end
