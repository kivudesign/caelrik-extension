// Runs the integration tests in a VS Code: the installed one when found, else a downloaded one,
// always with a profile of its own under .vscode-test.
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { runTests } from '@vscode/test-electron';

async function main(): Promise<void> {
  const root = resolve(__dirname, '..', '..', '..');
  const installed = process.env.VSCODE_PATH ?? join(process.env.LOCALAPPDATA ?? '', 'Programs', 'Microsoft VS Code', 'Code.exe');
  await runTests({
    vscodeExecutablePath: existsSync(installed) ? installed : undefined,
    extensionDevelopmentPath: root,
    extensionTestsPath: join(__dirname, 'suite'),
    launchArgs: [join(root, 'test-fixtures'), '--disable-extensions', '--user-data-dir', join(root, '.vscode-test', 'user-data')],
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
