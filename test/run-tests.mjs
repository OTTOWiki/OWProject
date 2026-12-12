/** npm test：先跑同一份 Node 语法/import 检查，再选择 Bun 或 Node 运行逻辑用例。 */
import { spawnSync } from 'node:child_process';
const syntax = spawnSync(process.execPath, ['test/check-syntax.mjs'], { stdio: 'inherit' });
if (syntax.status !== 0) process.exit(syntax.status ?? 1);

const hasBun = spawnSync('bun', ['--version'], { encoding: 'utf8' }).status === 0;
const command = hasBun ? 'bun' : process.execPath;
const args = hasBun ? ['test', 'test/run-bun.test.mjs'] : ['test/run-node.mjs'];
process.exit(spawnSync(command, args, { stdio: 'inherit' }).status ?? 1);
