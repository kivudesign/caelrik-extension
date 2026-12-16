import * as vscode from 'vscode';
import type { Bundle, Snippet } from './core/data';
import { planImports, qualifyBody } from './core/imports';
import { findProblems, scopeOf } from './core/rules';
import { classAt, classMarkdown, completionContext, methodMarkdown, methodOwner } from './core/context';

const SELECTOR: vscode.DocumentSelector = [
  'php', 'blade', 'twig', 'html', 'javascript', 'typescript', 'javascriptreact', 'typescriptreact', 'vue', 'svelte',
].map((language) => ({ language }));

export function registerLanguageFeatures(context: vscode.ExtensionContext, bundle: Bundle): void {
  context.subscriptions.push(
    vscode.languages.registerCompletionItemProvider(SELECTOR, new CompletionProvider(bundle), '\'', '"', '.', '-'),
    vscode.languages.registerHoverProvider(SELECTOR, new HoverProvider(bundle)),
    vscode.languages.registerCodeActionsProvider(SELECTOR, new FixProvider(bundle), {
      providedCodeActionKinds: [vscode.CodeActionKind.QuickFix],
    }),
  );
  registerDiagnostics(context, bundle);
}

/** The scope of a document, or null when Caelrik has nothing for it. */
function scope(document: vscode.TextDocument) {
  return scopeOf(document.languageId, document.fileName);
}

/** A completion item that inserts a snippet, with the use statements its classes need. */
export function snippetItem(document: vscode.TextDocument, snippet: Snippet, range: vscode.Range): vscode.CompletionItem {
  const item = new vscode.CompletionItem({ label: snippet.prefix, description: snippet.description }, vscode.CompletionItemKind.Snippet);
  item.filterText = snippet.prefix;
  item.range = range;
  item.sortText = '~' + snippet.prefix; // after the language's own suggestions
  let body = snippet.body.join('\n');
  if (snippet.scope === 'php' && snippet.uses.length > 0) {
    const autoImport = vscode.workspace.getConfiguration('caelrik').get<boolean>('autoImport', true);
    const plan = autoImport ? planImports(document.getText(), snippet.uses) : { offset: -1, text: '', qualify: snippet.uses };
    body = qualifyBody(body, plan.qualify);
    if (plan.offset >= 0) {
      item.additionalTextEdits = [vscode.TextEdit.insert(document.positionAt(plan.offset), plan.text)];
    }
  }
  item.insertText = new vscode.SnippetString(body);
  const preview = new vscode.SnippetString(body).value.replace(/\$\{\d+:([^}]*)\}/g, '$1').replace(/\$\{\d+\|([^,|]*)[^}]*\}/g, '$1').replace(/\$\d+/g, '').replace(/\\(.)/g, '$1');
  item.documentation = new vscode.MarkdownString().appendCodeblock(preview, snippet.scope === 'js' ? 'javascript' : snippet.scope === 'php' ? 'php' : 'html');
  return item;
}

class CompletionProvider implements vscode.CompletionItemProvider {
  constructor(private readonly bundle: Bundle) {}

  provideCompletionItems(document: vscode.TextDocument, position: vscode.Position): vscode.CompletionItem[] | undefined {
    const s = scope(document);
    if (s === null) {
      return undefined;
    }
    const linePrefix = document.lineAt(position).text.slice(0, position.character);
    const ctx = completionContext(linePrefix, s);
    if (ctx) {
      const range = new vscode.Range(position.translate(0, -ctx.prefix.length), position);
      return this.contextItems(ctx.kind, range);
    }

    // Snippets, on a word that could start one (cael, cael-gr…), outside strings and comments.
    const word = /[\w-]*$/.exec(linePrefix)![0];
    if (!'cael'.startsWith(word.slice(0, 4).toLowerCase()) || word.length === 0) {
      return undefined;
    }
    const range = new vscode.Range(position.translate(0, -word.length), position);
    return this.bundle.snippets.filter((sn) => sn.scope === s || (s === 'blade' && sn.scope === 'php' && insidePhp(document, position))).map((sn) => snippetItem(document, sn, range));
  }

  private contextItems(kind: string, range: vscode.Range): vscode.CompletionItem[] {
    const { theme, components, jsApi } = this.bundle.data;
    const values = (list: string[], detail: string) => list.map((v) => {
      const item = new vscode.CompletionItem(v, vscode.CompletionItemKind.EnumMember);
      item.detail = detail;
      item.range = range;
      return item;
    });
    switch (kind) {
      case 'tokens':
        return values(theme.tokens, 'Caelrik theme token');
      case 'modes':
        return values(theme.modes, 'Caelrik color mode');
      case 'shadows':
        return values(theme.shadows, 'Caelrik container shadow');
      case 'presets':
        return values(['bootstrap'], 'Caelrik theme preset');
      case 'components':
        return components.map((c) => {
          const item = new vscode.CompletionItem(c.name, vscode.CompletionItemKind.Class);
          item.detail = c.fqcn;
          item.documentation = new vscode.MarkdownString(classMarkdown(c));
          item.range = range;
          return item;
        });
      case 'js':
        return jsApi.map((f) => {
          const item = new vscode.CompletionItem(f.name, vscode.CompletionItemKind.Function);
          item.detail = 'Caelrik.' + f.signature;
          item.documentation = new vscode.MarkdownString(f.summary);
          const params = /\(([^)]*)\)/.exec(f.signature)?.[1].split(',').map((p) => p.trim().replace(/\s*=.*$/, '')).filter(Boolean) ?? [];
          item.insertText = new vscode.SnippetString(`${f.name}(${params.map((p, i) => `\${${i + 1}:${p.replace(/^\.\.\./, '')}}`).join(', ')})`);
          item.range = range;
          return item;
        });
      default:
        return [];
    }
  }
}

/** Whether a position of a Blade file is inside @php … @endphp or <?php … ?>. */
function insidePhp(document: vscode.TextDocument, position: vscode.Position): boolean {
  const before = document.getText(new vscode.Range(new vscode.Position(0, 0), position));
  const open = Math.max(before.lastIndexOf('@php'), before.lastIndexOf('<?php'));
  const close = Math.max(before.lastIndexOf('@endphp'), before.lastIndexOf('?>'));
  return open > close;
}

class HoverProvider implements vscode.HoverProvider {
  constructor(private readonly bundle: Bundle) {}

  provideHover(document: vscode.TextDocument, position: vscode.Position): vscode.Hover | undefined {
    const s = scope(document);
    const range = document.getWordRangeAtPosition(position, /[A-Za-z_]\w*/);
    if (s === null || !range) {
      return undefined;
    }
    const word = document.getText(range);
    const line = document.lineAt(position).text;
    const before = line.slice(0, range.start.character);

    // Caelrik.updateChart in JavaScript, Blade or Twig.
    if (/\bCaelrik\.$/.test(before)) {
      const f = this.bundle.data.jsApi.find((fn) => fn.name === word);
      return f ? new vscode.Hover(new vscode.MarkdownString().appendCodeblock('Caelrik.' + f.signature, 'javascript').appendMarkdown('\n\n' + f.summary), range) : undefined;
    }
    if (s === 'js' || s === 'twig') {
      return undefined;
    }

    const text = document.getText();
    if (/(?:->|::|\?->)\s*$/.test(before)) {
      const found = methodOwner(this.bundle, text, document.offsetAt(range.start), word);
      return found ? new vscode.Hover(new vscode.MarkdownString(methodMarkdown(found.owner, found.method)), range) : undefined;
    }
    if (/^[A-Z]/.test(word)) {
      const c = classAt(this.bundle, text, word);
      return c ? new vscode.Hover(new vscode.MarkdownString(classMarkdown(c)), range) : undefined;
    }
    return undefined;
  }
}

const SEVERITY = {
  error: vscode.DiagnosticSeverity.Error,
  warning: vscode.DiagnosticSeverity.Warning,
  info: vscode.DiagnosticSeverity.Information,
};

function registerDiagnostics(context: vscode.ExtensionContext, bundle: Bundle): void {
  const collection = vscode.languages.createDiagnosticCollection('caelrik');
  const timers = new Map<string, NodeJS.Timeout>();

  const lint = (document: vscode.TextDocument) => {
    const s = scope(document);
    if (s === null || s === 'js' || !vscode.workspace.getConfiguration('caelrik').get<boolean>('inspections.enabled', true)) {
      collection.delete(document.uri);
      return;
    }
    const diagnostics = findProblems(document.getText(), s, bundle.rules).map((p) => {
      const d = new vscode.Diagnostic(new vscode.Range(document.positionAt(p.start), document.positionAt(p.end)), p.rule.message, SEVERITY[p.rule.severity]);
      d.source = 'Caelrik';
      d.code = p.rule.id;
      return d;
    });
    collection.set(document.uri, diagnostics);
  };
  const later = (document: vscode.TextDocument) => {
    const key = document.uri.toString();
    clearTimeout(timers.get(key));
    timers.set(key, setTimeout(() => { timers.delete(key); lint(document); }, 300));
  };

  vscode.workspace.textDocuments.forEach(lint);
  context.subscriptions.push(
    collection,
    vscode.workspace.onDidOpenTextDocument(lint),
    vscode.workspace.onDidChangeTextDocument((e) => later(e.document)),
    vscode.workspace.onDidCloseTextDocument((d) => collection.delete(d.uri)),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration('caelrik.inspections')) {
        vscode.workspace.textDocuments.forEach(lint);
      }
    }),
  );
}

class FixProvider implements vscode.CodeActionProvider {
  constructor(private readonly bundle: Bundle) {}

  provideCodeActions(document: vscode.TextDocument, _range: vscode.Range, context: vscode.CodeActionContext): vscode.CodeAction[] {
    const actions: vscode.CodeAction[] = [];
    for (const d of context.diagnostics) {
      const rule = d.source === 'Caelrik' ? this.bundle.rules.find((r) => r.id === d.code) : undefined;
      if (!rule?.fix) {
        continue;
      }
      const action = new vscode.CodeAction(rule.fix.title, vscode.CodeActionKind.QuickFix);
      action.edit = new vscode.WorkspaceEdit();
      action.edit.replace(document.uri, d.range, rule.fix.text);
      action.diagnostics = [d];
      action.isPreferred = true;
      actions.push(action);
    }
    return actions;
  }
}
