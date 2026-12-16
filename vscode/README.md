# Caelrik UI for VS Code

Editor support for [Caelrik UI](https://kivudesign.github.io/caelrik/), the accessible, Bootstrap-based UI component suite for PHP, Laravel and Symfony.

## Snippets

Type `cael` in a PHP, Blade, Twig or JavaScript file.

- **`cael-<component>`** for each of the 48 components (`cael-grid`, `cael-chart`, `cael-scheduler`…). The `use` statement is added.
- **Patterns from the docs**: `cael-grid-full`, `cael-grid-laravel` (a grid class and its data endpoint), `cael-grid-respond`, `cael-column`, `cael-chart-rows`, `cael-chart-url`, `cael-form-full`, `cael-field`, `cael-field-select`, `cael-field-upload`, `cael-upload-endpoint`, `cael-editor-sanitize`, `cael-modal-form`, `cael-notify-flash`, `cael-scheduler-crud`, `cael-scheduler-respond`, `cael-tabs-full`, `cael-filemanager-connector`, `cael-theme`, `cael-assets`, `cael-registry`, `cael-component-class`.
- **Blade**: `cael` (`<x-caelrik :component="…" />`), `cael-assets`, `cael-assets-cdn`, `cael-layout`. **Twig**: `cael`, `cael-assets`.
- **JavaScript**: `cael-notify`, `cael-register`, `cael-update-chart`.

## Completion and hover

- Theme tokens, color modes and shadows: `->color('dark', '|')`, `->shadow('|')`, `Theme::preset('|')`.
- Component names in `$registry->create('|')`.
- The `Caelrik.` API (`notify`, `updateChart`, `refresh`…) in JavaScript, Blade and Twig.
- Hover a Caelrik class or method (`Grid::make()->caption()`, `$grid->pageSize()`, `fn (Column $c) => $c->searchable()`) for its signature, its documentation and a link to its page.

## Problems

- `FileManagerConnector::run(…, authorized: true)`: anyone could browse, upload and delete files.
- The Material and Tailwind themes, removed in 0.2.0 (`Assets::tags()`, `<x-caelrik-assets>`, `caelrik_assets()`), with a quick fix.
- A secret (`password`, `api_token`…) declared as a grid column.

## Theme files

`caelrik-theme.json` and `*.caelrik-theme.json` are validated and completed from Caelrik's theme schema. **Caelrik: New Theme File** creates one from the Bootstrap preset. **Check Theme Contrast** and **Build Theme Stylesheet** run `vendor/bin/caelrik-theme` (also in the file's context menu).

## Commands

**Caelrik: Run Setup Check** (`php artisan caelrik:check`, `php bin/console caelrik:check` or `vendor/bin/caelrik-check`), **Publish Assets**, **Open Documentation** (for the class at the cursor), **Insert Component**. The **Caelrik Components** view in the Explorer lists every component and its methods.

## Settings

| Setting | Default | |
|---|---|---|
| `caelrik.phpPath` | `php` | The PHP executable the commands run |
| `caelrik.inspections.enabled` | `true` | Report Caelrik problems |
| `caelrik.autoImport` | `true` | Add the `use` statements of PHP snippets |
| `caelrik.alwaysShowComponents` | `false` | Show the components view outside Caelrik projects |
