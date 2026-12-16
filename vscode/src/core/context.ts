import type { Bundle, ClassInfo, ComponentInfo, MethodInfo } from './data';

export type CompletionKind = 'tokens' | 'modes' | 'shadows' | 'presets' | 'components' | 'js';

export interface CompletionContext {
  kind: CompletionKind;
  /** The text typed so far that the completion replaces. */
  prefix: string;
}

/** What to complete at the end of this line prefix, in a PHP or a JavaScript file. */
export function completionContext(linePrefix: string, scope: 'php' | 'blade' | 'twig' | 'js'): CompletionContext | null {
  if (scope === 'js' || scope === 'blade' || scope === 'twig') {
    const js = /\bCaelrik\.(\w*)$/.exec(linePrefix);
    if (js) {
      return { kind: 'js', prefix: js[1] };
    }
    if (scope === 'js') {
      return null;
    }
  }
  const checks: [RegExp, CompletionKind][] = [
    [/->(?:color|rgb)\(\s*['"](?:light|dark)['"]\s*,\s*['"](\w*)$/, 'tokens'],
    [/->(?:color|rgb|palette)\(\s*['"](\w*)$/, 'modes'],
    [/->shadow\(\s*['"](\w*)$/, 'shadows'],
    [/Theme::preset\(\s*['"](\w*)$/, 'presets'],
    [/(?:->create|->has|registry\(\)->get)\(\s*['"]([\w-]*)$/, 'components'],
  ];
  for (const [re, kind] of checks) {
    const m = re.exec(linePrefix);
    if (m) {
      return { kind, prefix: m[1] };
    }
  }
  return null;
}

export interface MethodOwner {
  owner: ClassInfo | ComponentInfo;
  method: MethodInfo;
}

/**
 * The Caelrik class whose method `name` is called at `offset`, read from the statement it is in:
 * Grid::make('users')->caption('…') → Grid::caption. Builders reached through a callback
 * (fn (Column $c) => $c->searchable(false)) are found by their type hint. Null when no class of
 * that statement has the method.
 */
export function methodOwner(bundle: Bundle, text: string, offset: number, name: string): MethodOwner | null {
  // The statement: from the previous ; { or } (outside the current call) to the cursor.
  const start = Math.max(text.lastIndexOf(';', offset), text.lastIndexOf('{', offset), text.lastIndexOf('}', offset), 0);
  const statement = text.slice(start, offset);
  const named = new Set<string>();
  for (const m of statement.matchAll(/\b([A-Z]\w*)\s*(?:::|\$)/g)) {
    named.add(m[1]);
  }
  // Static calls name their class right before the method: Field::text.
  const direct = /\b([A-Z]\w*)::\s*$/.exec(text.slice(Math.max(0, offset - 80), offset));
  const order = direct ? [direct[1], ...[...named].reverse()] : [...named].reverse();
  // $grid->caption(): the class $grid was made from, earlier in the file.
  const receiver = /\$(\w+)\s*(?:\??->)/.exec(statement);
  if (receiver) {
    const assigned = [...text.slice(0, start).matchAll(new RegExp(`\\$${receiver[1]}\\s*=\\s*(?:new\\s+)?\\\\?(?:[\\w\\\\]*\\\\)?([A-Z]\\w*)\\s*(?:::|\\()`, 'g'))].pop();
    if (assigned) {
      order.push(assigned[1]);
    }
  }
  for (const short of order) {
    const owner = bundle.byShortName.get(short);
    const method = owner?.methods.find((m) => m.name === name);
    if (owner && method) {
      return { owner, method };
    }
  }
  return null;
}

/** The PHP class a short name refers to in this file: its use statement, else the Caelrik one. */
export function classAt(bundle: Bundle, text: string, short: string): ClassInfo | ComponentInfo | null {
  const use = new RegExp(`^use\\s+\\\\?([\\w\\\\]+\\\\${short})\\s*;`, 'm').exec(text);
  if (use) {
    const found = [...bundle.data.components, ...bundle.data.classes].find((c) => c.fqcn === use[1]);
    return found ?? null; // imported from another library
  }
  // Without an import, only claim the name in a file that uses Caelrik.
  return /Caelrik\\Ui\\/.test(text) ? bundle.byShortName.get(short) ?? null : null;
}

/** A Markdown description of a class, for a hover or a completion's documentation. */
export function classMarkdown(c: ClassInfo | ComponentInfo): string {
  const make = c.methods.find((m) => m.name === 'make');
  const parts = [`**${c.class}** · \`${c.fqcn}\``];
  if (c.summary) {
    parts.push(c.summary);
  }
  if (make) {
    parts.push('```php\n' + c.class + '::' + make.signature + '\n```');
  }
  parts.push(`[Caelrik documentation](${c.docs})`);
  return parts.join('\n\n');
}

export function methodMarkdown(owner: ClassInfo | ComponentInfo, m: MethodInfo): string {
  const parts = ['```php\n' + owner.class + (m.static ? '::' : '->') + m.signature + '\n```'];
  if (m.summary) {
    parts.push(m.summary);
  }
  if (m.params) {
    parts.push(Object.entries(m.params).map(([p, d]) => `- \`$${p}\`: ${d}`).join('\n'));
  }
  parts.push(`[${owner.class} documentation](${owner.docs})`);
  return parts.join('\n\n');
}
