# 🌐 DELIVERY · Teams::DashboardsController
# Rôle : tableau de bord AARRR de l'équipe : tuiles, entonnoir, cohortes (cadre paresseux), établissements ; lit AarrrReadPort
# ADR  : XXXX (journal d'événements), 0028 · UDR : XXXX (tableau de bord AARRR)
module Teams
  class DashboardsController < BaseController
    PERIODS = %w[7d 30d 90d year].freeze
    DEFAULT_PERIOD = "30d".freeze
    POPULATIONS = %w[students teachers].freeze
    GRAINS = %w[day week nth].freeze
    DEFAULT_GRAIN = "day".freeze
    DEFAULT_NTH = 7
    SORTS = %w[active_7d signups activated k revenue_xof].freeze
    STEPS = Queries::Analytics::AarrrQuery::STEPS.map(&:to_s).freeze
    MAX_PAGES = 40

    before_action :load_filters

    def show
      guarded do
        result = reader.tiles(**scope)
        @tiles = result.fetch(:tiles)
        @rolled_up_at = result.fetch(:rolled_up_at)
        @funnel = reader.funnel(from: @from, to: @to, school_id: @school&.id, classroom_id: @classroom&.id)
        read_step
        read_schools
      end
      render status: @failed ? :internal_server_error : :ok
    end

    # Cadre paresseux « Rétention par cohorte ».
    def cohorts
      @grain = GRAINS.include?(params[:grain]) ? params[:grain] : DEFAULT_GRAIN
      @nth = nth_param
      guarded(frame: "cohorts_frame") do
        @cohorts = reader.cohorts(grain: @grain.to_sym, step: (@nth if @grain == "nth"), **scope)
        render partial: "cohorts", locals: { rows: @cohorts }
      end
    end

    # Cadre « Voir plus » : les lignes de la page 1 à la page demandée, triées.
    def schools
      guarded(frame: "schools_more") do
        read_schools
        render partial: "schools"
      end
    end

    private

    # Un compte hors équipe ne reçoit pas de preuve que l'écran existe : 404, pas 403.
    def render_forbidden = render_not_found

    def reader = @reader ||= Repositories::Analytics::AarrrReadRepository.new

    def filter_options = @filter_options ||= Queries::Analytics::DashboardFilterOptions.new

    # Toute valeur hors liste vaut le défaut : un tableau (period[]=x), un hash ou un octet nul est ignoré.
    def load_filters
      @period = text_param(:period).in?(PERIODS) ? text_param(:period) : DEFAULT_PERIOD
      @population = text_param(:population).in?(POPULATIONS) ? text_param(:population) : "students"
      @to = Date.current
      @from = period_start
      @schools_options = filter_options.schools
      @school = text_param(:school) && @schools_options.find { it.public_id == text_param(:school) }
      @classrooms_options = @school ? filter_options.classrooms(school_id: @school.id) : []
      @classroom = text_param(:classroom) && @classrooms_options.find { it.public_id == text_param(:classroom) }
    end

    def period_start
      case @period
      when "year" then Entities::School::ReportingPeriod.school_year_start(@to)
      else @to - (Integer(@period.delete("d")) - 1)
      end
    end

    def scope
      { from: @from, to: @to, population: @population.to_sym, school_id: @school&.id, classroom_id: @classroom&.id }
    end

    def read_step
      @step = text_param(:step).in?(STEPS) ? text_param(:step) : nil
      return unless @step

      @step_rows = reader.funnel_by_class(step: @step.to_sym, from: @from, to: @to, school_id: @school&.id, classroom_id: @classroom&.id)
    end

    def read_schools
      @sort = text_param(:sort).in?(SORTS) ? text_param(:sort) : SORTS.first
      @page = Integer(text_param(:page).to_s, 10, exception: false).to_i.clamp(1, MAX_PAGES)
      pages = (1..@page).map { reader.schools(from: @from, to: @to, sort: @sort.to_sym, page: it, population: @population.to_sym) }
      @schools_rows = pages.flat_map { it.fetch(:rows) }
      @schools_total = pages.last.fetch(:total)
    end

    def nth_param
      value = Integer(text_param(:n).to_s, 10, exception: false)
      value&.between?(1, 90) ? value : DEFAULT_NTH
    end

    # Une lecture en échec ne casse pas l'écran : la phrase d'erreur et « Réessayer » prennent la place du bloc (UDR §3, états).
    def guarded(frame: nil)
      yield
    rescue ActiveRecord::ActiveRecordError => error
      Rails.error.report(error, handled: true, context: { screen: "aarrr_dashboard" })
      @failed = true
      return unless frame

      render partial: "frame_error", locals: { frame: }, status: :internal_server_error
    end

    # Un paramètre n'est lu que s'il est un texte sans octet nul (PostgreSQL le refuse).
    def text_param(key)
      value = params[key]
      value if value.is_a?(String) && !value.include?("\0")
    end
  end
end
