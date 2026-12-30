require "test_helper"

# js/apps/lnclass/deploy/role.sql: the TypeScript application reads and writes rows, Rails alone owns the tables.
class NodeRoleTest < ActiveSupport::TestCase
  ROLE_SQL = Rails.root.join("js/apps/lnclass/deploy/role.sql").read

  # Everything, the role included, goes away with the transaction of the test.
  setup do
    2.times { connection.execute(ROLE_SQL) }
    connection.execute("CREATE TABLE added_later (id serial PRIMARY KEY)")
    connection.execute("SET LOCAL ROLE lnclass_js")
  end

  test "it reads and writes every table, those of later migrations included" do
    connection.execute("INSERT INTO added_later DEFAULT VALUES")
    connection.execute("UPDATE added_later SET id = 7")
    assert_equal 7, connection.select_value("SELECT id FROM added_later")
    connection.execute("DELETE FROM added_later")

    closed = connection.tables.reject do |table|
      connection.select_value("SELECT bool_and(has_table_privilege(#{connection.quote("public.#{table}")}, p)) " \
                              "FROM unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE']) p")
    end
    assert_empty closed
  end

  test "it changes no table, no role and no schema but its own" do
    [ "CREATE TABLE public.intruse (id int)", "ALTER TABLE users ADD COLUMN intruse int", "DROP TABLE added_later",
      "TRUNCATE added_later", "CREATE SCHEMA intrus", "CREATE ROLE intrus" ].each do |statement|
      assert_raises(ActiveRecord::StatementInvalid, statement) { connection.transaction(requires_new: true) { connection.execute(statement) } }
    end
    connection.execute("CREATE TABLE lnclass_js_jobs.sienne (id int)")
  end

  test "it has no privilege of the server" do
    rights = connection.select_one("SELECT rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls FROM pg_roles " \
                                   "WHERE rolname = 'lnclass_js'")
    assert_equal [ false ], rights.values.uniq
  end

  private

  def connection = ActiveRecord::Base.connection
end
