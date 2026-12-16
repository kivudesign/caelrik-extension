// Turns the shared sources (caelrik.json, snippets.json, theme.schema.json) into what each IDE
// reads: VS Code's data files, and PhpStorm's resources and live templates.
//
//     node shared/build.mjs

import { mkdirSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = dirname(here);
const data = JSON.parse(readFileSync(join(here, 'caelrik.json'), 'utf8'));
const { snippets: handWritten } = JSON.parse(readFileSync(join(here, 'snippets.json'), 'utf8'));

// One snippet per component: cael-grid → $grid = Grid::make('grid');
const componentSnippets = data.components.map((c) => ({
  prefix: `cael-${c.name}`,
  scope: 'php',
  description: `${c.class}: ${c.summary || 'Caelrik component'}`.slice(0, 160),
  uses: [c.fqcn],
  body: [`\\$\${1:${c.name}} = ${c.class}::make('\${2:${c.name}}')$0;`],
}));
const snippets = [...componentSnippets, ...handWritten];
const clash = snippets.filter((s, i) => snippets.findIndex((t) => t.prefix === s.prefix && t.scope === s.scope) !== i);
if (clash.length) throw new Error('Duplicate snippet prefixes: ' + clash.map((s) => s.prefix).join(', '));

function write(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  console.log('wrote', path.slice(root.length + 1));
}

// ---- VS Code -------------------------------------------------------------------------------
const vscode = join(root, 'vscode');
write(join(vscode, 'data', 'caelrik.json'), JSON.stringify(data));
write(join(vscode, 'data', 'snippets.json'), JSON.stringify(snippets, null, 1));
mkdirSync(join(vscode, 'schemas'), { recursive: true });
copyFileSync(join(here, 'theme.schema.json'), join(vscode, 'schemas', 'theme.schema.json'));
copyFileSync(join(here, 'theme.preset.json'), join(vscode, 'data', 'theme.preset.json'));
copyFileSync(join(here, 'rules.json'), join(vscode, 'data', 'rules.json'));

// ---- PhpStorm ------------------------------------------------------------------------------
const resources = join(root, 'phpstorm', 'src', 'main', 'resources');
write(join(resources, 'caelrik', 'caelrik.json'), JSON.stringify(data));
mkdirSync(join(resources, 'caelrik'), { recursive: true });
copyFileSync(join(here, 'theme.schema.json'), join(resources, 'caelrik', 'theme.schema.json'));
copyFileSync(join(here, 'theme.preset.json'), join(resources, 'caelrik', 'theme.preset.json'));
copyFileSync(join(here, 'rules.json'), join(resources, 'caelrik', 'rules.json'));

const xml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\n/g, '&#10;');
const quote = (s) => '"' + s.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';

/**
 * VS Code snippet body → IntelliJ live template text and variables.
 * $N / ${N:default} / ${N|a,b|} → $VN$ (the same N mirrors), $0 → $END$, \$ → $$.
 */
export function toLiveTemplate(body) {
  const vars = new Map();
  let out = '';
  let i = 0;
  const readUntil = (end, raw = false) => {
    let text = '';
    while (i < body.length && body[i] !== end) {
      if (body[i] === '\\' && i + 1 < body.length) {
        text += raw ? body[i] + body[i + 1] : body[i + 1];
        i += 2;
      } else {
        text += body[i++];
      }
    }
    i++; // the closing character
    return text;
  };
  const variable = (n, def) => {
    if (n === '0') {
      out += '$END$';
      return;
    }
    const name = `V${n}`;
    if (!vars.has(name) || (def && !vars.get(name).default && !vars.get(name).choices)) {
      vars.set(name, def ?? {});
    }
    out += `$${name}$`;
  };
  while (i < body.length) {
    const ch = body[i];
    if (ch === '\\' && body[i + 1] === '$') {
      out += '$$';
      i += 2;
    } else if (ch === '$' && /\d/.test(body[i + 1] ?? '')) {
      let n = '';
      i++;
      while (/\d/.test(body[i] ?? '')) n += body[i++];
      variable(n);
    } else if (ch === '$' && body[i + 1] === '{') {
      i += 2;
      let n = '';
      while (/\d/.test(body[i])) n += body[i++];
      if (body[i] === ':') {
        i++;
        variable(n, { default: readUntil('}') });
      } else if (body[i] === '|') {
        i++;
        const list = readUntil('|', true);
        i++; // }
        const choices = list.split(/(?<!\\),/).map((c) => c.replace(/\\(.)/g, '$1'));
        variable(n, { choices });
      } else {
        i++;
        variable(n);
      }
    } else {
      out += ch;
      i++;
    }
  }
  return { text: out, vars };
}

// IntelliJ live template context ids, as PhpStorm's plugins declare them. Blade has none of its
// own: its templates are offered where HTML is.
const contexts = {
  php: ['PHP'],
  blade: ['HTML', 'HTML_TEXT'],
  twig: ['Twig'],
  js: ['JAVA_SCRIPT', 'TypeScript'],
};

// PhpStorm imports a class written fully qualified when toShortenFQNames is on.
function qualify(body, uses) {
  let text = body;
  for (const fqcn of uses) {
    const short = fqcn.split('\\').pop();
    text = text.replace(new RegExp(`(?<![\\w\\\\}$':])${short}\\b(?!')`, 'g'), '\\' + fqcn);
  }
  return text;
}

let templates = '';
const seen = new Set();
for (const s of snippets) {
  // Live template names must be unique per group: the same prefix in two languages gets a suffix.
  let name = s.prefix;
  if (seen.has(name)) name = `${s.prefix}-${s.scope}`;
  seen.add(name);
  const body = s.scope === 'php' ? qualify(s.body.join('\n'), s.uses) : s.body.join('\n');
  const { text, vars } = toLiveTemplate(body);
  const variables = [...vars.entries()]
    .sort(([a], [b]) => Number(a.slice(1)) - Number(b.slice(1)))
    .map(([name, v]) => {
      const expression = v.choices ? `enum(${v.choices.map(quote).join(',')})` : '';
      const def = v.choices ? quote(v.choices[0]) : v.default !== undefined ? quote(v.default) : '';
      return `    <variable name="${name}" expression="${xml(expression)}" defaultValue="${xml(def)}" alwaysStopAt="true" />`;
    })
    .join('\n');
  const ctx = contexts[s.scope].map((c) => `      <option name="${c}" value="true" />`).join('\n');
  templates += `  <template name="${xml(name)}" value="${xml(text)}" description="${xml(s.description)}" toReformat="${s.scope === 'php'}" toShortenFQNames="true">
${variables}${variables ? '\n' : ''}    <context>
${ctx}
    </context>
  </template>
`;
}
write(join(resources, 'liveTemplates', 'Caelrik.xml'), `<templateSet group="Caelrik">\n${templates}</templateSet>\n`);

console.log(`${snippets.length} snippets, ${data.components.length} components.`);
