# Pure Ruby, no Rails boot: the nightly dump of the production base (deploy/hostinger/compose.yaml, service backup).
# The script itself is run with fake PostgreSQL tools: a failed or truncated dump never replaces a good one.
require "minitest/autorun"
require "open3"
require "tmpdir"
require "yaml"

class SauvegardeProductionTest < Minitest::Test
  COMPOSE = YAML.safe_load_file(File.expand_path("../../deploy/hostinger/compose.yaml", __dir__), aliases: true)
  WHOLE = "echo '1; 0 1 TABLE DATA public users lnclass'".freeze

  def test_the_dumps_stay_in_a_volume_of_their_own_and_no_cloud_key_is_needed
    service = COMPOSE.fetch("services").fetch("backup")

    assert_includes service.fetch("volumes"), "backups:/backups"
    assert_includes COMPOSE.fetch("volumes").keys, "backups"
    assert_equal %w[TZ], service.fetch("environment").keys
  end

  def test_a_good_dump_replaces_the_one_of_the_same_weekday
    dumps, out = run_script(dump: "echo new > partial", list: WHOLE)

    assert_equal [ "new\n" ], dumps.values
    assert_match(/\Alnclass-jour-[1-7]\.dump\z/, dumps.keys.first)
    assert_includes out, "backup ok"
  end

  def test_a_failed_dump_keeps_the_old_one
    dumps, out = run_script(dump: "echo half > partial; exit 1", list: WHOLE)

    assert_equal [ "old\n" ], dumps.values
    assert_includes out, "BACKUP FAILED"
  end

  def test_a_dump_that_cannot_be_read_back_keeps_the_old_one
    [ "exit 1", "echo empty" ].each do |list|
      dumps, out = run_script(dump: "echo broken > partial", list:)

      assert_equal [ "old\n" ], dumps.values
      assert_includes out, "BACKUP FAILED"
    end
  end

  private

  # One pass: the fake sleep ends the script.
  def run_script(dump:, list:)
    Dir.mktmpdir do |dir|
      Dir.mkdir(File.join(dir, "backups"))
      Dir.mkdir(File.join(dir, "bin"))
      File.write(File.join(dir, "db_password"), "secret")
      File.write(File.join(dir, "backups", "lnclass-jour-#{Time.now.strftime('%u')}.dump"), "old\n")
      { "pg_dump" => dump, "pg_restore" => list, "sleep" => "kill $PPID" }.each do |name, body|
        file = File.join(dir, "bin", name)
        File.write(file, "#!/bin/sh\n#{body}\n")
        File.chmod(0o755, file)
      end
      script = COMPOSE.dig("configs", "backup_script", "content").gsub("$$", "$")
                      .gsub("/secrets/", "#{dir}/").gsub("/backups", "#{dir}/backups").gsub("/tmp/last_ok", "#{dir}/last_ok")
      out, = Open3.capture2e({ "PATH" => "#{dir}/bin:#{ENV.fetch('PATH')}" }, "sh", "-c", script)
      dumps = Dir[File.join(dir, "backups", "*.dump")].to_h { |path| [ File.basename(path), File.read(path) ] }
      [ dumps, out ]
    end
  end
end
