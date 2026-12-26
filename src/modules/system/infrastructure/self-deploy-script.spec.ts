import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const SCRIPT = path.resolve(import.meta.dirname, '../../../../scripts/self-deploy.sh')

function git(cwd: string, ...args: string[]): void {
  execFileSync('git', args, { cwd })
}

describe('scripts/self-deploy.sh', () => {
  let repository: string

  beforeEach(() => {
    repository = mkdtempSync(path.join(tmpdir(), 'nous-self-deploy-'))
    mkdirSync(path.join(repository, 'scripts'))
    copyFileSync(SCRIPT, path.join(repository, 'scripts', 'self-deploy.sh'))
    git(repository, 'init', '-q', '-b', 'main')
    git(repository, 'config', 'user.email', 'test@example.com')
    git(repository, 'config', 'user.name', 'Test')
    writeFileSync(path.join(repository, '.gitignore'), 'storage/\n')
    git(repository, 'add', '-A')
    git(repository, 'commit', '-q', '-m', 'init')
  })

  afterEach(() => rmSync(repository, { recursive: true, force: true }))

  function runChild(branch: string) {
    const result = spawnSync('bash', [path.join(repository, 'scripts', 'self-deploy.sh'), branch], {
      env: { ...process.env, SELF_DEPLOY_CHILD: '1' },
      encoding: 'utf8',
    })
    return { status: result.status, stderr: result.stderr, last: readFileSync(path.join(repository, 'storage/logs/self-deploy.last'), 'utf8') }
  }

  it('should refuse a branch outside nous/<code> before doing anything', () => {
    const result = spawnSync('bash', [path.join(repository, 'scripts', 'self-deploy.sh'), 'main'], { encoding: 'utf8' })

    expect(result.status).toBe(2)
    expect(result.stderr).toContain('branch inválida')
  })

  it('should not touch anything when the main checkout has uncommitted changes', () => {
    writeFileSync(path.join(repository, '.gitignore'), 'storage/\nmudou\n')

    const { status, last } = runChild('nous/nous-040')

    expect(status).toBe(1)
    expect(last).toContain('alterações sem commit; nada foi alterado')
  })

  it('should fail clearly when the task branch has no worktree in this repository', () => {
    const { status, last } = runChild('nous/nous-040')

    expect(status).toBe(1)
    expect(last).toContain('não achei o worktree da branch nous/nous-040')
  })
})
