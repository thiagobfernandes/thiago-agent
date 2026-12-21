// CommonJS (.cjs) porque o package.json usa "type": "module" e o pm2 carrega este arquivo com require.
module.exports = {
  apps: [
    {
      name: 'thiago-agent',
      script: 'dist/main.js',
      cwd: __dirname,
      interpreter: 'node',
      autorestart: true,
      min_uptime: '10s',
      max_restarts: 10,
      restart_delay: 5000,
      // Tempo para os shutdown hooks do Nest desconectarem o Baileys antes do SIGKILL.
      kill_timeout: 10000,
      out_file: 'storage/logs/app.out.log',
      error_file: 'storage/logs/app.error.log',
      merge_logs: true,
      time: true,
    },
  ],
}
