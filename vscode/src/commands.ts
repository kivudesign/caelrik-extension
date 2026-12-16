import * as vscode from 'vscode';
import type { Bundle, ClassInfo, ComponentInfo } from './core/data';
import { classAt } from './core/context';
import { snippetItem } from './language';

export function registerCommands(context: vscode.ExtensionContext, bundle: Bundle): void {
  const register = (id: string, fn: (...args: any[]) => unknown) =>
    context.subscriptions.push(vscode.commands.registerCommand(id, fn));

  register('caelrik.check', () => setupCheck());
  register('caelrik.publishAssets', () => publishAssets());
  register('caelrik.newTheme', () => newTheme(bundle));
  register('caelrik.themeCheck', (uri?: vscode.Uri) => theme('check', uri));
  register('caelrik.themeBuild', (uri?: vscode.Uri) => theme('build', uri));
  register('caelrik.openDocs', (target?: ClassInfo | { info: ClassInfo }) => openDocs(bundle, target));
  register('caelrik.insertComponent', (target?: ComponentInfo | { info: ComponentInfo }) => insertComponent(bundle, target));
}

function folder(uri?: vscode.Uri): vscode.WorkspaceFolder | undefined {
  const target = uri ?? vscode.window.activeTextEditor?.document.uri;
  return (target && vscode.workspace.getWorkspaceFolder(target)) ?? vscode.workspace.workspaceFolders?.[0];
}

async function exists(base: vscode.Uri, path: string): Promise<boolean> {
  try {
    await vscode.workspace.fs.stat(vscode.Uri.joinPath(base, path));
    return true;
  } catch {
    return false;
  }
}

/** Runs PHP with these arguments as a task, in the terminal panel. */
async function runPhp(ws: vscode.WorkspaceFolder, name: string, args: string[]): Promise<void> {
  const php = vscode.workspace.getConfiguration('caelrik').get<string>('phpPath', 'php');
  const task = new vscode.Task(
    { type: 'caelrik', command: name },
    ws,
    name,
    'Caelrik',
    new vscode.ProcessExecution(php, args, { cwd: ws.uri.fsPath }),
  );
  task.presentationOptions = { reveal: vscode.TaskRevealKind.Always, clear: true, panel: vscode.TaskPanelKind.Dedicated };
  await vscode.tasks.executeTask(task);
}

type Framework = 'laravel' | 'symfony' | 'plain';

async function framework(ws: vscode.WorkspaceFolder): Promise<Framework> {
  if (await exists(ws.uri, 'artisan')) {
    return 'laravel';
  }
  if (await exists(ws.uri, 'bin/console')) {
    return 'symfony';
  }
  return 'plain';
}

/** vendor/bin/<tool>, or bin/<tool> in a checkout of Caelrik itself. */
async function caelrikBin(ws: vscode.WorkspaceFolder, tool: string): Promise<string | undefined> {
  for (const path of [`vendor/bin/${tool}`, `bin/${tool}`]) {
    if (await exists(ws.uri, path)) {
      return path;
    }
  }
  return undefined;
}

function noWorkspace(): void {
  void vscode.window.showWarningMessage('Caelrik: open the folder of a PHP project first.');
}

async function setupCheck(): Promise<void> {
  const ws = folder();
  if (!ws) {
    return noWorkspace();
  }
  switch (await framework(ws)) {
    case 'laravel':
      return runPhp(ws, 'caelrik:check', ['artisan', 'caelrik:check']);
    case 'symfony':
      return runPhp(ws, 'caelrik:check', ['bin/console', 'caelrik:check']);
    default: {
      const bin = await caelrikBin(ws, 'caelrik-check');
      if (!bin) {
        void vscode.window.showErrorMessage('Caelrik: vendor/bin/caelrik-check was not found. Run "composer require caelrik/ui" first.');
        return;
      }
      return runPhp(ws, 'caelrik-check', [bin]);
    }
  }
}

async function publishAssets(): Promise<void> {
  const ws = folder();
  if (!ws) {
    return noWorkspace();
  }
  switch (await framework(ws)) {
    case 'laravel':
      return runPhp(ws, 'publish assets', ['artisan', 'vendor:publish', '--tag=caelrik-assets', '--force']);
    case 'symfony':
      return runPhp(ws, 'install assets', ['bin/console', 'assets:install']);
    default: {
      const choice = await vscode.window.showInformationMessage(
        'Plain PHP: serve vendor/caelrik/ui/public at a URL and pass it to Assets::tags(), or load the assets from the CDN with Assets::tags(Assets::cdnUrl()).',
        'Open the guide',
      );
      if (choice) {
        void vscode.env.openExternal(vscode.Uri.parse('https://kivudesign.github.io/caelrik/guide/plain-php'));
      }
    }
  }
}

async function newTheme(bundle: Bundle): Promise<void> {
  const ws = folder();
  if (!ws) {
    return noWorkspace();
  }
  const name = await vscode.window.showInputBox({
    title: 'New Caelrik theme',
    prompt: 'The theme\'s name',
    value: 'Acme',
    validateInput: (v) => (/^[\p{L}\p{N} ._-]{1,60}$/u.test(v) ? undefined : 'Letters, digits, spaces, . _ and -; at most 60.'),
  });
  if (!name) {
    return;
  }
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'theme';
  const uri = vscode.Uri.joinPath(ws.uri, `${slug}.caelrik-theme.json`);
  if (await exists(ws.uri, `${slug}.caelrik-theme.json`)) {
    void vscode.window.showWarningMessage(`Caelrik: ${slug}.caelrik-theme.json already exists.`);
  } else {
    const theme = JSON.parse(bundle.preset);
    theme.name = name;
    await vscode.workspace.fs.writeFile(uri, Buffer.from(JSON.stringify(theme, null, 4) + '\n', 'utf8'));
  }
  await vscode.window.showTextDocument(uri);
}

async function theme(command: 'check' | 'build', uri?: vscode.Uri): Promise<void> {
  const file = uri ?? vscode.window.activeTextEditor?.document.uri;
  if (!file || !file.fsPath.endsWith('.json')) {
    void vscode.window.showWarningMessage('Caelrik: open a theme JSON file (caelrik-theme.json) first.');
    return;
  }
  const ws = folder(file);
  if (!ws) {
    return noWorkspace();
  }
  const bin = await caelrikBin(ws, 'caelrik-theme');
  if (!bin) {
    void vscode.window.showErrorMessage('Caelrik: vendor/bin/caelrik-theme was not found. Run "composer require caelrik/ui" first.');
    return;
  }
  await vscode.workspace.textDocuments.find((d) => d.uri.toString() === file.toString())?.save();
  const input = vscode.workspace.asRelativePath(file, false);
  if (command === 'check') {
    return runPhp(ws, 'theme check', [bin, 'check', input]);
  }
  const base = input.replace(/^.*[\\/]/, '').replace(/(\.caelrik-theme|caelrik-theme)?\.json$/, '') || 'theme';
  const output = await vscode.window.showInputBox({
    title: 'Build the theme stylesheet',
    prompt: 'Where to write the stylesheet, from the project folder. Load it with customTheme.',
    value: `public/css/${base}.css`,
  });
  if (output) {
    return runPhp(ws, 'theme build', [bin, 'build', input, output]);
  }
}

async function openDocs(bundle: Bundle, target?: ClassInfo | { info: ClassInfo }): Promise<void> {
  let info: ClassInfo | undefined = target && 'info' in target ? target.info : target;
  const editor = vscode.window.activeTextEditor;
  if (!info && editor) {
    const range = editor.document.getWordRangeAtPosition(editor.selection.active, /[A-Z]\w*/);
    info = range ? classAt(bundle, editor.document.getText(), editor.document.getText(range)) ?? undefined : undefined;
  }
  if (!info) {
    const all = [...bundle.data.components, ...bundle.data.classes];
    const pick = await vscode.window.showQuickPick(
      all.map((c) => ({ label: c.class, description: c.fqcn, detail: c.summary, c })),
      { title: 'Caelrik documentation', matchOnDescription: true, matchOnDetail: true },
    );
    info = pick?.c;
  }
  if (info) {
    await vscode.env.openExternal(vscode.Uri.parse(info.docs));
  }
}

async function insertComponent(bundle: Bundle, target?: ComponentInfo | { info: ComponentInfo }): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  if (!editor || editor.document.languageId !== 'php') {
    void vscode.window.showWarningMessage('Caelrik: open a PHP file to insert a component into.');
    return;
  }
  let info: ComponentInfo | undefined = target && 'info' in target ? target.info : target;
  if (!info) {
    const pick = await vscode.window.showQuickPick(
      bundle.data.components.map((c) => ({ label: c.class, description: c.name, detail: c.summary, c })),
      { title: 'Insert a Caelrik component', matchOnDetail: true },
    );
    info = pick?.c;
  }
  const snippet = info && bundle.snippets.find((s) => s.scope === 'php' && s.prefix === `cael-${info!.name}`);
  if (!snippet) {
    return;
  }
  const position = editor.selection.active;
  const item = snippetItem(editor.document, snippet, new vscode.Range(position, position));
  // Imports first: inserting the snippet starts its placeholders, which another edit would end.
  if (item.additionalTextEdits?.length) {
    await editor.edit((b) => item.additionalTextEdits!.forEach((e) => b.insert(e.range.start, e.newText)));
  }
  await editor.insertSnippet(item.insertText as vscode.SnippetString, editor.selection.active);
}
