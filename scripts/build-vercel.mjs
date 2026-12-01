/** Build workspace and operator console for one same-origin deployment. Codex, 2026-11-01. */
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync } from 'node:fs';

function build(workspace, extra = []) {
  const result = spawnSync('npm', ['run', 'build', '--workspace', workspace, ...extra], { stdio: 'inherit' });
  if (result.error || result.status !== 0) throw new Error(`Build failed for ${workspace}`);
}

build('@hospitalityos/workspace');
build('@hospitalityos/admin', ['--', '--base=/admin/']);
if (!existsSync('apps/admin/dist/index.html')) throw new Error('Admin build output is missing');
cpSync('apps/admin/dist', 'apps/workspace/dist/admin', { recursive: true });
