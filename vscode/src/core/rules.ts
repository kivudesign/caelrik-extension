import type { Rule, SnippetScope } from './data';

export interface Problem {
  rule: Rule;
  start: number;
  end: number;
}

/** The scope of a file for snippets and rules, from its language id and name; null: none. */
export function scopeOf(languageId: string, fileName: string): SnippetScope | null {
  const name = fileName.toLowerCase();
  if (languageId === 'blade' || name.endsWith('.blade.php')) {
    return 'blade';
  }
  if (languageId === 'twig' || name.endsWith('.twig')) {
    return 'twig';
  }
  if (languageId === 'php') {
    return 'php';
  }
  if (['javascript', 'typescript', 'javascriptreact', 'typescriptreact', 'vue', 'svelte'].includes(languageId)) {
    return 'js';
  }
  return null;
}

const compiled = new Map<string, RegExp>();

/** The problems the rules find in a file's text. */
export function findProblems(text: string, scope: SnippetScope, rules: Rule[]): Problem[] {
  const problems: Problem[] = [];
  // Rules are cheap, but skip files that cannot match any of them.
  if (!/FileManagerConnector|Assets::tags|caelrik_assets|x-caelrik-assets|->column|Column::make/.test(text)) {
    return problems;
  }
  for (const rule of rules) {
    // A Blade file is PHP too.
    if (!rule.scopes.includes(scope)) {
      continue;
    }
    for (const pattern of rule.patterns) {
      let re = compiled.get(pattern);
      if (!re) {
        re = new RegExp(pattern, 'gd');
        compiled.set(pattern, re);
      }
      re.lastIndex = 0;
      for (const m of text.matchAll(re)) {
        const range = m.indices?.groups?.target;
        if (range) {
          problems.push({ rule, start: range[0], end: range[1] });
        }
      }
    }
  }
  return problems;
}
