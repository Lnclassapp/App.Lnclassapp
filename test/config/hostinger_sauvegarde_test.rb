require "test_helper"
require "open3"
require "tmpdir"
require "yaml"

# ADR-0140, amendment of 2026-12-30 (chantier fichiers-sur-le-vps): the nightly backup of the production keeps the base
# and the files on the server. The script of deploy/hostinger/compose.yaml really runs here, with a fake pg_dump and disk.
class HostingerSauvegardeTest < ActiveSupport::TestCase
  PATH = Rails.root.join("deploy/hostinger/compose.yaml")
  COMPOSE = YAML.load_file(PATH, aliases: true)

  setup do
    @dir = Dir.mktmpdir
    write("secrets/db_password", "secret")
    write("storage/ab/cd/abcd", "audio")
    FileUtils.mkdir_p("#{@dir}/backups")
    healthy_commands
    bin("sleep", "exit 9") # ends the nightly loop, set -e
  end

  teardown { FileUtils.rm_rf(@dir) }

  test "a backup holds the base and every file, and is announced healthy" do
    out, = run_backup

    assert_match(/backup ok \S+ \(1 files\)/, out)
    assert_equal [ "base\n", "audio" ], [ File.read("#{backups.sole}/base.dump"), File.read("#{backups.sole}/files/ab/cd/abcd") ]
    assert_equal %w[base.dump files], Dir.children(backups.sole).sort
    assert_path_exists "#{@dir}/tmp/last_ok"
  end

  test "an unchanged file takes no more room, a new or completed one is copied, a deleted one stays in the older backup" do
    old = "#{@dir}/backups/lnclass-#{1.day.ago.strftime('%Y%m%d')}-031500"
    write("storage/ef/partial", "whole file")
    write("storage/new file", "image")
    { "ab/cd/abcd" => "audio", "ef/partial" => "whole", "gone" => "x" }.each { |name, body| write("#{old.delete_prefix("#{@dir}/")}/files/#{name}", body) }

    run_backup

    files = "#{(backups - [ old ]).sole}/files"
    assert_equal File.stat("#{old}/files/ab/cd/abcd").ino, File.stat("#{files}/ab/cd/abcd").ino
    assert_equal [ "whole file", "image" ], [ File.read("#{files}/ef/partial"), File.read("#{files}/new file") ]
    assert_not File.exist?("#{files}/gone")
    assert_path_exists "#{old}/files/gone"
  end

  test "backups older than 7 days go after a success, and nothing else" do
    kept = [ "lnclass-#{6.days.ago.strftime('%Y%m%d')}-031500", "lnclass-20200101-031500-garder", "autre" ]
    [ *kept, "lnclass-20200101-031500" ].each { |name| write("backups/#{name}/base.dump", "x") }

    out, = run_backup

    created = File.basename(out[/backup ok (\S+)/, 1])
    assert_equal [ *kept, created ].sort, Dir.children("#{@dir}/backups").sort
  end

  test "a nearly full disk drops the expired backups first, never the most recent one" do
    expired = %w[lnclass-20200101-031500 lnclass-20200102-031500]
    expired.each { |name| write("backups/#{name}/base.dump", "x") }
    bin("df", "echo Use%; echo ' 90%'")

    _, err = run_backup

    assert_match(/BACKUP FAILED/, err)
    assert_equal [ expired.last ], Dir.children("#{@dir}/backups")

    write("backups/#{expired.first}/base.dump", "x")
    bin("df", "echo Use%; if [ -d '#{@dir}/backups/#{expired.first}' ]; then echo ' 90%'; else echo ' 40%'; fi")

    out, = run_backup

    assert_match(/backup ok/, out)
    assert_not_includes Dir.children("#{@dir}/backups"), expired.first
  end

  test "a failed dump, an unreadable one, a failed copy or a nearly full disk keeps the old backups, leaves nothing half written and stays unhealthy" do
    write("backups/lnclass-20200101-031500/base.dump", "x")
    { "pg_dump" => "exit 1", "pg_restore" => "exit 1", "cp" => "exit 1", "df" => "echo Use%; echo ' 85%'" }.each do |name, body|
      healthy_commands # one failure at a time
      bin(name, body)
      _, err = run_backup

      assert_match(/BACKUP FAILED/, err, name)
      assert_equal [ "lnclass-20200101-031500" ], Dir.children("#{@dir}/backups")
      assert_not File.exist?("#{@dir}/tmp/last_ok")
    end
  end

  test "a failed backup is tried again ten minutes later, a successful one waits for the night" do
    bin("pg_dump", "exit 1")
    bin("sleep", %(echo "sleep $1"; #{healthy_dump_command}; [ "$1" = 600 ] || exit 9))

    out, err = run_backup

    assert_equal 1, err.scan("BACKUP FAILED").size
    assert_match(/\Asleep 600\nbackup ok .+\nsleep \d+\n\z/, out)
  end

  test "the backup reads the files without writing them, depends on no bucket, and the compose fits Hostinger's limit" do
    backup = COMPOSE.dig("services", "backup")

    assert_equal [ "secrets:/secrets:ro", "storage:/storage:ro", "backups:/backups" ], backup.fetch("volumes")
    assert_equal({ "TZ" => "Europe/Paris" }, backup.fetch("environment"))
    assert_empty %w[storage backups] - COMPOSE.fetch("volumes").keys
    # Sent without its comment lines (script/hostinger/deployer.py, without_comments).
    assert_operator PATH.read.gsub(/^[ \t]*#(?!!).*\n/, "").length, :<=, 8192
  end

  test "the files volume is given to the application's user before it starts" do
    secrets, app = COMPOSE.fetch("services").values_at("secrets", "app")

    assert_includes secrets.fetch("command").last, "chown 1000:1000 /storage"
    assert_includes secrets.fetch("volumes"), "storage:/storage"
    assert_includes app.fetch("volumes"), "storage:/rails/storage"
  end

  private

  # The base comes back while the script waits.
  def healthy_dump_command = "cp '#{@dir}/path/pg_dump.ok' '#{@dir}/path/pg_dump'"

  def healthy_commands
    %w[pg_dump pg_dump.ok].each do |name|
      bin(name, %([ "$PGPASSWORD" = secret ] || exit 1; while [ "$1" != --file ]; do shift; done; echo base > "$2"))
    end
    bin("pg_restore", %([ "$1 $2" = "-f /dev/null" ] && grep -q base "$3"))
    bin("df", "echo Use%; echo ' 40%'")
    bin("cp", %(PATH=${PATH#*:} exec cp "$@"))
  end

  def run_backup
    FileUtils.mkdir_p("#{@dir}/tmp")
    script = COMPOSE.dig("configs", "backup_script", "content").gsub("$$", "$")
                    .gsub(%r{/(secrets|storage|backups|tmp)(?=[/\s")])}) { "#{@dir}/#{Regexp.last_match(1)}" }
    out, err, = Open3.capture3({ "PATH" => "#{@dir}/path:#{ENV.fetch('PATH')}" }, "sh", "-c", script)
    [ out, err ]
  end

  def backups = Dir.glob("#{@dir}/backups/lnclass-*")

  def write(path, body)
    file = "#{@dir}/#{path}"
    FileUtils.mkdir_p(File.dirname(file))
    File.write(file, body)
  end

  def bin(name, body)
    write("path/#{name}", "#!/bin/sh\n#{body}\n")
    File.chmod(0o755, "#{@dir}/path/#{name}")
  end
end
