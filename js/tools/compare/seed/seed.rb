# Graine du comparateur : une petite école fictive, toujours la même. Lancée par seed/build.sh dans le Rails de référence, sur une base
# vide. Comptes, codes et adresses : seed/README.md. Aucune donnée réelle.
raise "Base non vide" if Orm::User.exists?
raise "Rails de référence seulement" unless defined?(ReferenceClock)

require "active_support/test_case"
Dir[Rails.root.join("test/support/factories/*.rb")].sort_by { File.basename(it) == "sequence.rb" ? "" : it }.each { require it }

# Le hasard de l'application devient une suite fixe : mêmes public_id et mêmes jetons à chaque construction.
module SecureRandom
  SEED = Random.new(20_261_216)
  def self.gen_random(size) = SEED.bytes(size)
  def self.bytes(size) = SEED.bytes(size)
end
ActiveModel::SecurePassword.min_cost = true
ActionController::Base.allow_forgery_protection = false

class ReferenceSeed
  Factories.constants.each { include Factories.const_get(it) }

  NOW = ReferenceClock.instant.in_time_zone
  attr_reader :db

  def initialize
    @db = {}
    @http = {}
  end

  # Ce que la graine a déjà créé, par nom : ref(:awa), ref(:thales)…
  def ref(name) = @db.fetch(name)
  def keep(name, record) = @db[name] = record

  # Adresse publique lisible de 14 caractères base58 : « Awa » → « Awa11111111111 », « Eleve1 » → « ELeve111111111 »
  # (0, O, I et l n'existent pas en base58 : ils deviennent o, o, i et L).
  def pid(name)
    raise "public_id illisible : #{name}" unless name.match?(/\A[0-9A-Za-z]{1,14}\z/)

    name.tr("0OIl", "ooiL").ljust(14, "1")
  end

  # at("2026-12-07 08:15") { … } : tout ce qui suit se passe à cet instant.
  def at(text, &) = ReferenceClock.at(Time.find_zone!("UTC").parse(text), &)

  def file_fixture(path) = Rails.root.join("test/fixtures/files", path)

  # Une requête de l'application, avec le compte donné : l'historique naît du vrai code, événements d'usage compris.
  def request_as(user, verb, path, params = {})
    http = @http[user.id] ||= ActionDispatch::Integration::Session.new(Rails.application).tap do |session|
      session.host! "localhost"
      session.https!
    end
    token = "graine-#{user.id}-#{Time.current.to_i}"
    login = create_login_session(user:, token:)
    login.update!(second_factor_verified_at: Time.current) if user.role == "team"
    jar = ActionDispatch::Request.new(Rails.application.env_config.dup).cookie_jar
    jar.signed[:session_token] = token
    http.cookies["session_token"] = jar[:session_token]
    http.public_send(verb, path, params:, headers: { "REMOTE_ADDR" => "10.0.0.#{user.id % 250}" })
    raise "#{verb} #{path} → #{http.response.status} #{http.response.body[0, 400]}" unless http.response.status < 400

    http.response
  ensure
    login&.destroy!
  end

  def run
    %i[places people content learning rooms office extras].each { |part| public_send(part) }
    settle
    puts "#{Orm::User.count} comptes, #{Orm::ExerciseSession.count} copies, #{Orm::AnalyticsEvent.count} événements"
  end

  # Les jetons que PostgreSQL tire au hasard deviennent fixes ; ce qui ne sert qu'aux requêtes de la graine s'efface.
  def settle
    sql = ActiveRecord::Base.connection
    { "schools" => %w[direction_invite_token team_invite_token], "classrooms" => %w[link_token], "teacher_schools" => %w[invite_token],
      "teacher_profiles" => %w[referral_token] }.each do |table, columns|
      columns.each { |column| sql.execute("UPDATE #{sql.quote_table_name(table)} SET #{sql.quote_column_name(column)} = substr(md5(#{sql.quote("#{table}.#{column}.")} || id), 1, 12)") }
    end
    sql.execute("UPDATE classrooms SET join_code = translate(substr(md5('classe.' || id), 1, 6), '01', 'yz')")
    Orm::ExerciseSession.order(:id).each_with_index { |session, index| session.update_columns(public_id: pid("Copie#{index + 1}z")) }
    sql.tables.grep(/\Asolid_(cache|cable|queue)/).each { sql.execute("TRUNCATE #{sql.quote_table_name(it)} CASCADE") }
    office_failed_job
    photos
    logins
  end
end
Dir[File.join(__dir__, "parts/*.rb")].sort.each { require it }
ReferenceSeed.new.run
