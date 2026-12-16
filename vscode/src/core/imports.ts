/**
 * Where and what to write so a PHP snippet's classes resolve: `use` statements at the top of the
 * file, or, where a `use` cannot go (a template without <?php at its top) or the short name is
 * already taken by another class, the class written fully qualified in the snippet itself.
 */
export interface ImportPlan {
  /** Offset in the document to insert `text` at; -1 when there is nothing to insert. */
  offset: number;
  text: string;
  /** Classes to write fully qualified in the snippet. */
  qualify: string[];
}

const USE_LINE = /^use\s+([\w\\]+)(?:\s+as\s+(\w+))?\s*;[^\n]*$/gm;

export function planImports(text: string, uses: string[]): ImportPlan {
  const plan: ImportPlan = { offset: -1, text: '', qualify: [] };
  if (uses.length === 0) {
    return plan;
  }

  // Only a file that starts in PHP can take a use statement.
  const open = /^\s*<\?php\b[^\n]*\n?/.exec(text);
  if (!open) {
    plan.qualify = [...uses];
    return plan;
  }

  const imported = new Map<string, string>(); // short or alias → fqcn
  let lastUseEnd = -1;
  for (const m of text.matchAll(USE_LINE)) {
    const fqcn = m[1].replace(/^\\/, '');
    imported.set(m[2] ?? fqcn.split('\\').pop()!, fqcn);
    lastUseEnd = m.index! + m[0].length;
  }
  // Grouped uses (use Caelrik\Ui\Components\{Grid, Chart};): count their names as taken.
  for (const m of text.matchAll(/^use\s+([\w\\]+)\\\{([^}]*)\}\s*;/gm)) {
    for (const part of m[2].split(',')) {
      const [name, alias] = part.trim().split(/\s+as\s+/);
      if (name) {
        imported.set(alias ?? name.split('\\').pop()!, `${m[1]}\\${name}`);
      }
    }
    lastUseEnd = Math.max(lastUseEnd, m.index! + m[0].length);
  }

  const missing: string[] = [];
  for (const fqcn of uses) {
    const short = fqcn.split('\\').pop()!;
    const existing = imported.get(short);
    if (existing === fqcn) {
      continue;
    }
    // Another class under this name, or a class of that name declared here: write it in full.
    if (existing !== undefined || new RegExp(`\\b(?:class|interface|trait|enum)\\s+${short}\\b`).test(text)) {
      plan.qualify.push(fqcn);
      continue;
    }
    missing.push(fqcn);
    imported.set(short, fqcn);
  }
  if (missing.length === 0) {
    return plan;
  }

  const lines = missing.sort().map((fqcn) => `use ${fqcn};`).join('\n');
  if (lastUseEnd >= 0) {
    plan.offset = lastUseEnd;
    plan.text = '\n' + lines;
    return plan;
  }
  const namespace = /^namespace\s+[\w\\]+\s*;[^\n]*$/m.exec(text);
  if (namespace) {
    plan.offset = namespace.index + namespace[0].length;
    plan.text = '\n\n' + lines;
    return plan;
  }
  // After <?php and declare(strict_types=1);
  const declare = /^\s*declare\s*\([^)]*\)\s*;[^\n]*$/m.exec(text);
  const end = declare && declare.index < 200 ? declare.index + declare[0].length : open[0].length - (open[0].endsWith('\n') ? 1 : 0);
  plan.offset = end;
  plan.text = '\n\n' + lines;
  return plan;
}

/** Writes the given classes fully qualified in a snippet body, where it names them. */
export function qualifyBody(body: string, fqcns: string[]): string {
  let out = body;
  for (const fqcn of fqcns) {
    const short = fqcn.split('\\').pop()!;
    // Not part of a longer name (ProductGrid, ${1:Product}Grid), not a string ('Grid').
    out = out.replace(new RegExp(`(?<![\\w\\\\}$':])${short}\\b(?!')`, 'g'), '\\\\' + fqcn.replace(/\\/g, '\\\\'));
  }
  return out;
}
