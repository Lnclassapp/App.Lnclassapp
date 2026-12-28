# Sans Solid Queue : une tâche de fond reste en base, elle ne part jamais pendant une comparaison.
threads 1, 3
bind "tcp://127.0.0.1:#{ENV.fetch('PORT')}"
http_content_length_limit 55 * 1024 * 1024
