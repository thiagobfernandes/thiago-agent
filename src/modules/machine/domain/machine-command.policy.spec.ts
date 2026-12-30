import { MachineCommandRiskEnum as Risk } from './enums/machine-command-risk.enum.js'
import { assessMachineCommand, assessMachineCommands, isInstallCommand } from './machine-command.policy.js'

const scope = { workspacePath: '/work/orb-001', autonomous: true }

describe('assessMachineCommand', () => {
  it.each([
    'git status',
    'git log --oneline -5',
    'git fetch origin main',
    'git add -A',
    'git add src/a.ts "docs/plano novo.md"',
    'git commit -m "feat: filtro (parte 1)"',
    "git commit -am 'fix: custo de $5'",
    'git branch nous/orb-001-b',
    'mkdir -p src/novo/pasta',
    'mkdir /work/orb-001/docs',
    'npm install zod@^4.0.0 --save-exact',
    'npm ci',
    'pnpm add -D @types/node',
  ])('routine: %s', (command) => {
    expect(assessMachineCommand(command, scope).risk).toBe(Risk.ROUTINE)
  })

  it.each([
    'git push origin nous/orb-001',
    'git commit --amend -m x',
    'git commit -m x --no-verify',
    'git diff --output=/etc/x',
    'git diff --ext-diff',
    'git add ../outro',
    'git add /etc/passwd',
    'git branch -D main',
    'git checkout main',
    'git reset --hard',
    'git -C /outro status',
    'git fetch ext::sh',
    'git fetch https://example.com/x.git',
    'mkdir ../fora',
    'mkdir /etc/x',
    'mkdir .git/hooks',
    'mkdir ~/x',
    'npm install -g zod',
    'npm install ../pacote',
    'npm install git+https://example.com/x.git',
    'npm install --prefix=/outro zod',
    'npm run build',
    'sudo pacman -S jq',
    'rm -rf dist',
    'git status && rm -rf dist',
    'git status; ls',
    'git log | sh',
    'git log > /etc/x',
    'git commit -m "$(id)"',
    'git commit -m "`id`"',
    'git add a" "b',
    'curl https://example.com',
  ])('sensitive: %s', (command) => {
    expect(assessMachineCommand(command, scope).risk).toBe(Risk.SENSITIVE)
  })

  it.each(['', '  ', 'git status\nrm -rf /', 'pm2 restart thiago-agent', './scripts/restart.sh', 'docker stop thiago-agent-postgres-1'])(
    'refused: %j',
    (command) => {
      expect(assessMachineCommand(command, scope).risk).toBe(Risk.REFUSED)
    },
  )

  it('counts only git reads as routine when the task has no autonomy', () => {
    const assess = (command: string) => assessMachineCommand(command, { ...scope, autonomous: false }).risk
    expect(assess('git status')).toBe(Risk.ROUTINE)
    expect(assess('git commit -m x')).toBe(Risk.SENSITIVE)
    expect(assess('npm install zod')).toBe(Risk.SENSITIVE)
  })

  it('takes the highest risk of the list', () => {
    expect(assessMachineCommands(['git status', 'git push'], scope).risk).toBe(Risk.SENSITIVE)
    expect(assessMachineCommands(['git push', 'pm2 stop all'], scope).risk).toBe(Risk.REFUSED)
  })

  it('knows which commands touch the dependencies', () => {
    expect(isInstallCommand('npm install zod')).toBe(true)
    expect(isInstallCommand('npm run install')).toBe(false)
  })
})
