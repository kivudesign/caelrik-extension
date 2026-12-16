<?php

declare(strict_types=1);

/*
 * Reads a Caelrik UI checkout and writes shared/caelrik.json: every component and public class,
 * their public methods with signatures and the first sentence of their PHPDoc, the docs page of
 * each component, the theme tokens and the JavaScript API. Both the VS Code extension and the
 * PhpStorm plugin are built from that file (see shared/build.mjs).
 *
 *     php shared/generate.php <path to caelrik checkout> [<git ref>]
 */

if ($argc < 2) {
    fwrite(STDERR, "Usage: php shared/generate.php <caelrik checkout> [<ref>]\n");
    exit(2);
}

$root = rtrim(str_replace('\\', '/', realpath($argv[1]) ?: $argv[1]), '/');
$ref = $argv[2] ?? 'main';
if (!is_file($root . '/src/Component.php')) {
    fwrite(STDERR, "$root is not a Caelrik checkout (src/Component.php is missing).\n");
    exit(2);
}

// The package's own PSR-4 autoloader; vendor/ is used too when the checkout has one.
if (is_file($root . '/vendor/autoload.php')) {
    require $root . '/vendor/autoload.php';
}
spl_autoload_register(static function (string $class) use ($root): void {
    $prefix = 'Caelrik\\Ui\\';
    if (str_starts_with($class, $prefix)) {
        $file = $root . '/src/' . str_replace('\\', '/', substr($class, strlen($prefix))) . '.php';
        if (is_file($file)) {
            require $file;
        }
    }
});

const DOCS_BASE = 'https://kivudesign.github.io/caelrik/';

/** The first sentence (or paragraph) of a docblock, without tags. */
function summary(string|false $doc): string
{
    if ($doc === false) {
        return '';
    }
    $lines = [];
    foreach (preg_split('/\R/', $doc) as $line) {
        $line = preg_replace('#^\s*(/\*\*|\*/|\*)\s?#', '', $line);
        $line = preg_replace('#\*/\s*$#', '', $line);
        if (str_starts_with(ltrim($line), '@')) {
            break;
        }
        $lines[] = rtrim($line);
    }
    $text = trim(implode("\n", $lines));
    $paragraph = preg_split('/\n\s*\n/', $text)[0] ?? '';

    return trim(preg_replace('/\s+/', ' ', $paragraph));
}

/** @param array<string, string> $params name => text, from the @param tags. */
function paramDocs(string|false $doc): array
{
    $out = [];
    if ($doc === false) {
        return $out;
    }
    // A @param runs until the next tag or the end of the docblock.
    $body = preg_replace('#^\s*/\*\*|\*/\s*$#', '', $doc);
    $body = preg_replace('#^\s*\* ?#m', '', $body);
    if (preg_match_all('/@param\s+\S+(?:\s+\.\.\.)?\s+\$(\w+)\s*(.*?)(?=\n\s*@|\z)/s', $body, $m, PREG_SET_ORDER)) {
        foreach ($m as $match) {
            $out[$match[1]] = trim(preg_replace('/\s+/', ' ', $match[2]));
        }
    }

    return $out;
}

function typeName(?ReflectionType $type): string
{
    if ($type === null) {
        return '';
    }
    $name = (string) $type;

    // Short class names read better in a tooltip: Caelrik\Ui\Components\Grid\Column → Column.
    return preg_replace_callback('/[A-Za-z_\\\\]+\\\\([A-Za-z_]+)/', static fn ($m) => $m[1], $name);
}

function defaultValue(ReflectionParameter $p): string
{
    if (!$p->isDefaultValueAvailable()) {
        return '';
    }
    if ($p->isDefaultValueConstant()) {
        return ' = ' . preg_replace('/^.*\\\\/', '', (string) $p->getDefaultValueConstantName());
    }
    $value = $p->getDefaultValue();

    return ' = ' . match (true) {
        $value === null => 'null',
        is_bool($value) => $value ? 'true' : 'false',
        is_array($value) => $value === [] ? '[]' : '[…]',
        is_string($value) => "'" . $value . "'",
        default => (string) $value,
    };
}

function describeMethod(ReflectionMethod $m): array
{
    $params = [];
    $insert = [];
    $docs = paramDocs($m->getDocComment());
    foreach ($m->getParameters() as $i => $p) {
        $type = typeName($p->getType());
        $params[] = trim($type . ' ' . ($p->isVariadic() ? '...' : '') . '$' . $p->getName() . defaultValue($p));
        if (!$p->isOptional()) {
            $insert[] = $p->getName();
        }
    }
    $return = typeName($m->getReturnType());

    return array_filter([
        'name' => $m->getName(),
        'static' => $m->isStatic(),
        'signature' => $m->getName() . '(' . implode(', ', $params) . ')' . ($return !== '' ? ': ' . $return : ''),
        'summary' => summary($m->getDocComment()),
        'params' => $docs === [] ? null : $docs,
        'required' => $insert === [] ? null : $insert,
    ], static fn ($v) => $v !== null);
}

function describeClass(ReflectionClass $c): array
{
    $methods = [];
    foreach ($c->getMethods(ReflectionMethod::IS_PUBLIC) as $m) {
        if (str_starts_with($m->getName(), '__') || $m->isAbstract() && $c->isAbstract()) {
            continue;
        }
        $methods[$m->getName()] = describeMethod($m);
    }
    ksort($methods);

    return [
        'class' => $c->getShortName(),
        'fqcn' => $c->getName(),
        'summary' => summary($c->getDocComment()),
        'methods' => array_values($methods),
    ];
}

// Each component's docs page: the page named after it, else the first page that shows X::make.
$pages = [];
foreach (glob($root . '/site/components/*.md') as $file) {
    $pages[basename($file, '.md')] = file_get_contents($file);
}
function docsPage(string $short, string $name, array $pages): ?string
{
    $kebab = strtolower(preg_replace('/(?<!^)[A-Z]/', '-$0', $short));
    foreach ([$name, $kebab, strtolower($short)] as $candidate) {
        if (isset($pages[$candidate])) {
            return 'components/' . $candidate;
        }
    }
    foreach ($pages as $page => $text) {
        if ($page !== 'index' && preg_match('/\b' . preg_quote($short, '/') . '::make\b/', $text)) {
            return 'components/' . $page;
        }
    }

    return null;
}

$registry = Caelrik\Ui\ComponentRegistry::withDefaults();
$components = [];
foreach ($registry->all() as $name => $class) {
    $c = new ReflectionClass($class);
    $page = docsPage($c->getShortName(), $name, $pages);
    $components[] = ['name' => $name] + describeClass($c) + ['docs' => $page !== null ? DOCS_BASE . $page : DOCS_BASE . 'components/'];
}
usort($components, static fn ($a, $b) => strcmp($a['class'], $b['class']));

// Every other public, concrete class: Column, Field, Assets, Theme, EditorHtml, data sources…
$classes = [];
$componentClasses = array_column($components, 'fqcn');
$it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($root . '/src', FilesystemIterator::SKIP_DOTS));
foreach ($it as $file) {
    if ($file->getExtension() !== 'php') {
        continue;
    }
    $relative = substr(str_replace('\\', '/', $file->getPathname()), strlen($root . '/src/'), -4);
    $fqcn = 'Caelrik\\Ui\\' . str_replace('/', '\\', $relative);
    // Framework adapters need Laravel or Symfony to load: describe them only when they do.
    try {
        if (!class_exists($fqcn) && !interface_exists($fqcn) && !trait_exists($fqcn)) {
            continue;
        }
    } catch (Throwable) {
        continue;
    }
    $c = new ReflectionClass($fqcn);
    if (in_array($fqcn, $componentClasses, true) || $c->isInterface() || $c->isTrait() || $c->isEnum()) {
        continue;
    }
    if ($c->isAbstract() && $fqcn !== Caelrik\Ui\Component::class) {
        continue;
    }
    if (str_contains((string) $c->getDocComment(), '@internal')) {
        continue;
    }
    $classes[] = describeClass($c) + ['docs' => DOCS_BASE . classDocsPage($fqcn)];
}

function classDocsPage(string $fqcn): string
{
    $map = [
        'Caelrik\\Ui\\Components\\Grid\\' => 'components/grid',
        'Caelrik\\Ui\\Components\\Form\\' => 'components/form',
        'Caelrik\\Ui\\Components\\Action' => 'components/actions',
        'Caelrik\\Ui\\Theme\\' => 'guides/theming',
        'Caelrik\\Ui\\Upload\\' => 'components/upload',
        'Caelrik\\Ui\\FileManager\\' => 'components/file-manager',
        'Caelrik\\Ui\\Support\\EditorHtml' => 'components/editor',
        'Caelrik\\Ui\\Support\\Icon' => 'guide/icons',
        'Caelrik\\Ui\\Adapters\\Laravel\\' => 'guide/laravel',
        'Caelrik\\Ui\\Adapters\\Symfony\\' => 'guide/symfony',
        'Caelrik\\Ui\\Data\\' => 'guide/data',
        'Caelrik\\Ui\\Setup\\' => 'guide/getting-started',
        'Caelrik\\Ui\\Assets' => 'guide/getting-started',
    ];
    foreach ($map as $prefix => $page) {
        if (str_starts_with($fqcn, $prefix)) {
            return $page;
        }
    }

    return 'guide/how-it-works';
}
usort($classes, static fn ($a, $b) => strcmp($a['fqcn'], $b['fqcn']));

// The JavaScript API (window.Caelrik), from resources/js/index.js.
$js = file_get_contents($root . '/resources/js/index.js');
$jsApi = [];
if (preg_match('/const Caelrik = \{(.*?)\};/s', $js, $m)) {
    foreach (preg_split('/[\s,]+/', trim($m[1]), -1, PREG_SPLIT_NO_EMPTY) as $fn) {
        $jsApi[$fn] = '';
    }
}
$jsDocs = [
    'register' => ['register(name, initializer)', 'Registers the browser initializer of a component: Caelrik.register(\'my-widget\', (element, options) => {…}). Register its PHP class in the ComponentRegistry.'],
    'init' => ['init(root = document)', 'Initializes the Caelrik components under root, e.g. after inserting HTML.'],
    'notify' => ['notify(type, message)', 'Shows a notification: Caelrik.notify(\'success\', \'Saved.\'). Types: success, info, warning, danger.'],
    'registerChartTheme' => ['registerChartTheme(name, theme)', 'Registers an ECharts theme for Chart::theme(\'name\'), before or after charts load: Caelrik.registerChartTheme(\'brand\', {color: [\'#0b5\', \'#e60\']}).'],
    'updateChart' => ['updateChart(target, data)', 'Gives a chart new data, e.g. from a WebSocket: Caelrik.updateChart(\'sales\', {labels: […], datasets: [{label: \'Sales\', data: […]}]}). A gauge takes a value, a sparkline its values.'],
    'updateDiagram' => ['updateDiagram(target, state)', 'Gives a diagram its state: Caelrik.updateDiagram(\'signup\', {current: \'valid\', done: [\'form\']}).'],
    'updateProgress' => ['updateProgress(target, data)', 'Moves a progress: Caelrik.updateProgress(\'export\', {value: 40, status: \'Page 40 of 120\'}), or {state: \'done\'}.'],
    'trackProgress' => ['trackProgress(target, url, options)', 'Follows an operation the page started: its URL is asked until it is done ({stream: true}: Server-Sent Events).'],
    'updateTimeline' => ['updateTimeline(target, data)', 'Adds or updates a timeline\'s events: Caelrik.updateTimeline(\'order\', {events: [{key: \'shipped\', title: \'Shipped\', current: true}]}).'],
    'trackTimeline' => ['trackTimeline(target, url, options)', 'The timeline follows that URL ({stream: true}: Server-Sent Events).'],
    'refresh' => ['refresh(...ids)', 'Those components load their data again: Caelrik.refresh(\'members\', \'sales\').'],
];
$jsOut = [];
foreach (array_keys($jsApi) as $fn) {
    [$sig, $sum] = $jsDocs[$fn] ?? [$fn . '(…)', ''];
    $jsOut[] = ['name' => $fn, 'signature' => $sig, 'summary' => $sum];
}

$data = [
    'generatedFrom' => ['repository' => 'https://github.com/kivudesign/caelrik', 'ref' => $ref],
    'docsBase' => DOCS_BASE,
    'components' => $components,
    'classes' => $classes,
    'theme' => [
        'tokens' => Caelrik\Ui\Theme\Theme::TOKENS,
        'modes' => Caelrik\Ui\Theme\Theme::MODES,
        'shadows' => Caelrik\Ui\Theme\Theme::SHADOWS,
        'removedBases' => Caelrik\Ui\Theme\Theme::REMOVED_BASES,
    ],
    'jsApi' => $jsOut,
];

$out = __DIR__ . '/caelrik.json';
file_put_contents($out, json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) . "\n");
copy($root . '/theme/theme.schema.json', __DIR__ . '/theme.schema.json');
copy($root . '/theme/presets/bootstrap.json', __DIR__ . '/theme.preset.json');

printf("Wrote %s: %d components, %d classes, %d JS functions.\n", $out, count($components), count($classes), count($jsOut));
