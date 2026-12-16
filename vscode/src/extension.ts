import * as vscode from 'vscode';
import { join } from 'node:path';
import { loadBundle, type Bundle } from './core/data';
import { registerLanguageFeatures } from './language';
import { registerCommands } from './commands';
import { ComponentsView } from './tree';

export function activate(context: vscode.ExtensionContext): void {
  const bundle: Bundle = loadBundle(join(context.extensionPath, 'data'));

  registerLanguageFeatures(context, bundle);
  registerCommands(context, bundle);
  context.subscriptions.push(vscode.window.registerTreeDataProvider('caelrik.components', new ComponentsView(bundle)));

  void detectProject();
  const watcher = vscode.workspace.createFileSystemWatcher('**/composer.json');
  watcher.onDidChange(detectProject);
  watcher.onDidCreate(detectProject);
  context.subscriptions.push(watcher);
}

/** Sets caelrik.inProject when a workspace composer.json requires caelrik/ui (or is Caelrik). */
async function detectProject(): Promise<void> {
  let found = false;
  for (const folder of vscode.workspace.workspaceFolders ?? []) {
    try {
      const raw = await vscode.workspace.fs.readFile(vscode.Uri.joinPath(folder.uri, 'composer.json'));
      const composer = JSON.parse(Buffer.from(raw).toString('utf8'));
      if (composer.name === 'caelrik/ui' || composer.require?.['caelrik/ui'] || composer['require-dev']?.['caelrik/ui']) {
        found = true;
        break;
      }
    } catch {
      // No composer.json, or not JSON.
    }
  }
  await vscode.commands.executeCommand('setContext', 'caelrik.inProject', found);
}

export function deactivate(): void {}
