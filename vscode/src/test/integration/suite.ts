// Inside the extension host: the extension, activated in a real VS Code.
import * as assert from 'node:assert/strict';
import * as vscode from 'vscode';

const tests: [string, () => Promise<void>][] = [];
const test = (name: string, fn: () => Promise<void>) => tests.push([name, fn]);

async function open(language: string, content: string): Promise<vscode.TextEditor> {
  const doc = await vscode.workspace.openTextDocument({ language, content });
  return vscode.window.showTextDocument(doc);
}

async function waitFor<T>(fn: () => T | undefined, ms = 5000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const v = fn();
    if (v !== undefined) return v;
    if (Date.now() > end) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 100));
  }
}

const at = (doc: vscode.TextDocument, needle: string, delta = 0) => doc.positionAt(doc.getText().indexOf(needle) + delta);

async function complete(doc: vscode.TextDocument, pos: vscode.Position, trigger?: string) {
  return (await vscode.commands.executeCommand<vscode.CompletionList>('vscode.executeCompletionItemProvider', doc.uri, pos, trigger)).items;
}
const label = (i: vscode.CompletionItem) => (typeof i.label === 'string' ? i.label : i.label.label);

test('activates and registers its commands', async () => {
  const ext = vscode.extensions.getExtension('caelrik-ui.caelrik-ui')!;
  await ext.activate();
  const commands = await vscode.commands.getCommands(true);
  for (const id of ['caelrik.check', 'caelrik.publishAssets', 'caelrik.newTheme', 'caelrik.themeCheck', 'caelrik.themeBuild', 'caelrik.openDocs', 'caelrik.insertComponent']) {
    assert.ok(commands.includes(id), id);
  }
});

test('completes theme tokens', async () => {
  const { document } = await open('php', "<?php\n$theme->color('dark', 'prim');\n");
  const items = await complete(document, at(document, "prim'", 4), "'");
  assert.ok(items.some((i) => label(i) === 'primaryHover'), items.map(label).join());
});

test('a component snippet adds its use statement', async () => {
  const { document } = await open('php', '<?php\n\nnamespace App;\n\ncael-gri\n');
  const items = await complete(document, at(document, 'cael-gri', 8));
  const grid = items.find((i) => label(i) === 'cael-grid');
  assert.ok(grid, items.map(label).slice(0, 20).join());
  assert.equal((grid.insertText as vscode.SnippetString).value, "\\$${1:grid} = Grid::make('${2:grid}')$0;");
  assert.equal(grid.additionalTextEdits?.[0].newText, '\n\nuse Caelrik\\Ui\\Components\\Grid;');
});

test('completes the Caelrik JavaScript API', async () => {
  const { document } = await open('javascript', 'Caelrik.upd');
  const items = await complete(document, at(document, 'upd', 3), '.');
  assert.ok(items.some((i) => label(i) === 'updateChart'));
});

test('reports problems, with a quick fix', async () => {
  const { document } = await open('php', "<?php\nFileManagerConnector::run($config, authorized: true);\necho Assets::tags('/assets', theme: 'material');\n");
  const diagnostics = await waitFor(() => {
    const d = vscode.languages.getDiagnostics(document.uri).filter((x) => x.source === 'Caelrik');
    return d.length === 2 ? d : undefined;
  });
  assert.deepEqual(diagnostics.map((d) => d.code).sort(), ['filemanager-authorized-true', 'removed-theme']);
  const theme = diagnostics.find((d) => d.code === 'removed-theme')!;
  const actions = await vscode.commands.executeCommand<vscode.CodeAction[]>('vscode.executeCodeActionProvider', document.uri, theme.range);
  const fix = actions.find((a) => a.title === 'Remove the theme argument');
  assert.ok(fix?.edit);
  await vscode.workspace.applyEdit(fix.edit);
  assert.ok(document.getText().includes("Assets::tags('/assets');"));
});

test('hovers Caelrik methods and classes', async () => {
  const { document } = await open('php', "<?php\nuse Caelrik\\Ui\\Components\\Grid;\n$grid = Grid::make('u')->caption('Users');\n");
  const text = async (needle: string) => {
    const hovers = await vscode.commands.executeCommand<vscode.Hover[]>('vscode.executeHoverProvider', document.uri, at(document, needle, 1));
    return hovers.flatMap((h) => h.contents.map((c) => (typeof c === 'string' ? c : (c as vscode.MarkdownString).value))).join('\n');
  };
  assert.match(await text('caption'), /Grid->caption\(string \$caption/);
  assert.match(await text('Grid::make'), /Caelrik\\Ui\\Components\\Grid/);
});

test('validates theme files with the schema', async () => {
  const uri = vscode.Uri.joinPath(vscode.workspace.workspaceFolders![0].uri, 'bad.caelrik-theme.json');
  await vscode.workspace.fs.writeFile(uri, Buffer.from('{"name": "Bad", "light": {}, "dark": {}, "shadow": "huge"}'));
  try {
    const document = await vscode.workspace.openTextDocument(uri);
    await vscode.window.showTextDocument(document);
    const d = await waitFor(() => {
      const list = vscode.languages.getDiagnostics(uri);
      return list.length > 0 ? list : undefined;
    }, 15000);
    assert.ok(d.length > 0);
  } finally {
    await vscode.commands.executeCommand('workbench.action.closeAllEditors');
    await vscode.workspace.fs.delete(uri);
  }
});

export async function run(): Promise<void> {
  let failed = 0;
  for (const [name, fn] of tests) {
    try {
      await fn();
      console.log(`  ✔ ${name}`);
    } catch (e) {
      failed++;
      console.log(`  ✖ ${name}\n    ${(e as Error).stack ?? e}`);
    } finally {
      await vscode.commands.executeCommand('workbench.action.closeAllEditors');
    }
  }
  console.log(`${tests.length - failed} passed, ${failed} failed`);
  if (failed) throw new Error(`${failed} integration test(s) failed`);
}
