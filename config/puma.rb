# This configuration file will be evaluated by Puma. The top-level methods that
# are invoked here are part of Puma's configuration DSL. For more information
# about methods provided by the DSL, see https://puma.io/puma/Puma/DSL.html.
#
# Puma starts a configurable number of processes (workers) and each process
# serves each request in a thread from an internal thread pool.
#
# You can control the number of workers using ENV["WEB_CONCURRENCY"]. You
# should only set this value when you want to run 2 or more workers. The
# default is already 1. You can set it to `auto` to automatically start a worker
# for each available processor.
#
# The ideal number of threads per worker depends both on how much time the
# application spends waiting for IO operations and on how much you wish to
# prioritize throughput over latency.
#
# As a rule of thumb, increasing the number of threads will increase how much
# traffic a given process can handle (throughput), but due to CRuby's
# Global VM Lock (GVL) it has diminishing returns and will degrade the
# response time (latency) of the application.
#
# The default is set to 3 threads as it's deemed a decent compromise between
# throughput and latency for the average Rails application.
#
# Any libraries that use a connection pool or another resource pool should
# be configured to provide at least as many connections as the number of
# threads. This includes Active Record's `pool` parameter in `database.yml`.
threads_count = ENV.fetch("RAILS_MAX_THREADS", 3)
threads threads_count, threads_count

# Specifies the `port` that Puma will listen on to receive requests; default is 3000.
port ENV.fetch("PORT", 3000)

# Body size limit, checked before Rack reads or writes anything: 55 MB. The largest legitimate request is the
# course_tree import (50 MB in total, app/domain/entities/catalog/import_kind.rb) plus its multipart envelope.
# Anonymous and global, it also covers the endpoints that read an uploaded file (threat A in
# docs/chantiers/images-dans-les-cours/menace.md). Puma answers 413 beyond it.
http_content_length_limit 55 * 1024 * 1024

# Allow puma to be restarted by `bin/rails restart` command.
plugin :tmp_restart

# ADR-0052, amended by ADR-0108: the Solid Queue worker always runs inside Puma, in development as in production,
# except in a PR environment (jobs run in the web process there, so the service can sleep), and while the
# TypeScript application runs the tasks (RAILS_JOBS=off, set by script/hostinger/deployer.py only). Keep this exact line:
# test/guards/repository_rules_test.rb refuses any other condition.
require_relative "pr_environment"
plugin :solid_queue unless PrEnvironment.active? || ENV["RAILS_JOBS"] == "off"

# Specify the PID file. Defaults to tmp/pids/server.pid in development.
# In other environments, only set the PID file if requested.
pidfile ENV["PIDFILE"] if ENV["PIDFILE"]
