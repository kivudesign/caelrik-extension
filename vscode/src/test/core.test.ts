import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { loadBundle } from '../core/data';
import { planImports, qualifyBody } from '../core/imports';
import { findProblems, scopeOf } from '../core/rules';
import { classAt, completionContext, methodOwner } from '../core/context';

const bundle = loadBundle(join(__dirname, '..', '..', 'data'));
const GRID = 'Caelrik\\Ui\\Components\\Grid';
const COLUMN = 'Caelrik\\Ui\\Components\\Grid\\Column';

test('the bundle has every component, with a docs page and snippets', () => {
  assert.equal(bundle.data.components.length, 48);
  for (const c of bundle.data.components) {
    assert.match(c.docs, /^https:\/\/kivudesign\.github\.io\/caelrik\//, c.class);
    assert.ok(bundle.snippets.some((s) => s.prefix === `cael-${c.name}`), c.name);
  }
  assert.ok(bundle.byShortName.get('Column')?.methods.some((m) => m.name === 'searchable'));
});

test('imports go after the last use statement and skip what is imported', () => {
  const text = `<?php\n\nnamespace App;\n\nuse ${GRID};\nuse Foo\\Bar;\n\nclass X {}\n`;
  const plan = planImports(text, [GRID, COLUMN]);
  assert.equal(plan.text, `\nuse ${COLUMN};`);
  assert.equal(text.slice(0, plan.offset).endsWith('use Foo\\Bar;'), true);
  assert.deepEqual(plan.qualify, []);
});

test('imports go after the namespace, or after <?php and declare', () => {
  const ns = `<?php\n\nnamespace App\\Ui;\n\nfinal class A {}\n`;
  const a = planImports(ns, [GRID]);
  assert.equal(ns.slice(0, a.offset), '<?php\n\nnamespace App\\Ui;');
  assert.equal(a.text, `\n\nuse ${GRID};`);

  const plain = `<?php\ndeclare(strict_types=1);\n\n$x = 1;\n`;
  const b = planImports(plain, [GRID]);
  assert.equal(plain.slice(0, b.offset), '<?php\ndeclare(strict_types=1);');
});

test('a template without <?php at its top, or a taken name, gets the class in full', () => {
  assert.deepEqual(planImports('<html><?= 1 ?>', [GRID]).qualify, [GRID]);
  const taken = planImports('<?php\nuse Other\\Grid;\n', [GRID]);
  assert.deepEqual(taken.qualify, [GRID]);
  assert.equal(taken.offset, -1);
  assert.equal(
    qualifyBody("\\$g = Grid::make('${1:Grid}')->x(fn (Column \\$c) => 1); // ${1:Product}Grid", [GRID]),
    "\\$g = \\\\Caelrik\\\\Ui\\\\Components\\\\Grid::make('${1:Grid}')->x(fn (Column \\$c) => 1); // ${1:Product}Grid",
  );
});

test('grouped use statements count as imported', () => {
  const plan = planImports('<?php\nuse Caelrik\\Ui\\Components\\{Grid, Chart};\n', [GRID]);
  assert.equal(plan.offset, -1);
  assert.deepEqual(plan.qualify, []);
});

test('rules find the problems, with exact ranges', () => {
  const text = "<?php\nFileManagerConnector::run(FileManagerConfig::local(base_path('f'), UploadRules::documents()), authorized: true);\n";
  const [p] = findProblems(text, 'php', bundle.rules);
  assert.equal(p.rule.id, 'filemanager-authorized-true');
  assert.equal(text.slice(p.start, p.end), 'true');

  const blade = '<x-caelrik-assets theme="material" custom-theme="/a.css" />';
  const [q] = findProblems(blade, 'blade', bundle.rules);
  assert.equal(blade.slice(q.start, q.end), ' theme="material"');
  assert.equal(q.rule.fix?.text, '');

  assert.deepEqual(findProblems("Assets::tags('/assets')", 'php', bundle.rules), []);
  assert.equal(findProblems("->column('api_token')", 'php', bundle.rules)[0].rule.id, 'secret-column');
});

test('scopes come from the language and the file name', () => {
  assert.equal(scopeOf('php', 'a/b/view.blade.php'), 'blade');
  assert.equal(scopeOf('html', 'base.html.twig'), 'twig');
  assert.equal(scopeOf('php', 'a.php'), 'php');
  assert.equal(scopeOf('typescriptreact', 'a.tsx'), 'js');
  assert.equal(scopeOf('markdown', 'a.md'), null);
});

test('completion contexts', () => {
  assert.deepEqual(completionContext("$t->color('dark', 'prim", 'php'), { kind: 'tokens', prefix: 'prim' });
  assert.deepEqual(completionContext("$t->color('", 'php'), { kind: 'modes', prefix: '' });
  assert.deepEqual(completionContext("$t->shadow('", 'php'), { kind: 'shadows', prefix: '' });
  assert.deepEqual(completionContext("$registry->create('gr", 'php'), { kind: 'components', prefix: 'gr' });
  assert.deepEqual(completionContext('  Caelrik.upd', 'js'), { kind: 'js', prefix: 'upd' });
  assert.equal(completionContext('Caelrik.upd', 'php'), null);
  assert.equal(completionContext("$x->label('", 'php'), null);
});

test('hover finds the class of a method from its statement', () => {
  const text = "<?php\nuse Caelrik\\Ui\\Components\\Grid;\n$grid = Grid::make('u')\n  ->caption('Users')\n  ->column('id', null, fn (Column $c) => $c->searchable(false))\n  ->export('csv');\n$grid->pageSize(25);\n";
  const at = (needle: string) => text.indexOf(needle);
  assert.equal(methodOwner(bundle, text, at('caption'), 'caption')?.owner.class, 'Grid');
  assert.equal(methodOwner(bundle, text, at('searchable'), 'searchable')?.owner.class, 'Column');
  assert.equal(methodOwner(bundle, text, at('export'), 'export')?.owner.class, 'Grid');
  assert.equal(methodOwner(bundle, text, at('pageSize'), 'pageSize')?.owner.class, 'Grid');
  assert.equal(methodOwner(bundle, text, at('caption'), 'nope'), null);
});

test('a class name is Caelrik only when imported from it, or in a file that uses it', () => {
  assert.equal(classAt(bundle, `<?php\nuse ${GRID};\n`, 'Grid')?.fqcn, GRID);
  assert.equal(classAt(bundle, '<?php\nuse Other\\Grid;\n', 'Grid'), null);
  assert.equal(classAt(bundle, '<?php\n$x = new Grid();\n', 'Grid'), null);
});
