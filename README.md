# Caelrik UI editor extensions

Editor support for [Caelrik UI](https://github.com/kivudesign/caelrik) in **VS Code** and **PhpStorm**, built from one shared description of the library.

```
shared/              one source for both IDEs
  generate.php       reads a Caelrik checkout (Reflection) → caelrik.json, theme.schema.json, theme.preset.json
  snippets.json      hand-written snippets (VS Code syntax); one per component is added at build
  rules.json         inspections, as regexes both JavaScript and Java run
  build.mjs          → vscode/data, vscode/schemas, phpstorm/src/main/resources (incl. live templates)
vscode/              the VS Code extension (TypeScript)
phpstorm/            the PhpStorm plugin (Kotlin, IntelliJ Platform Gradle Plugin 2)
```

## What both offer

| Feature | VS Code | PhpStorm |
|---|---|---|
| Snippets: `cael-<component>` for all 48 components, plus patterns (grid/chart endpoints, forms, uploads, modal form, scheduler, file manager, theme, component class), Blade/Twig tags, `Caelrik.*` JS | completion items, `use` statements added | live templates (group *Caelrik*), FQNs shortened to imports |
| Completion: theme tokens / modes / shadows in `->color()`, `->shadow()`, `Theme::preset()`; component names in `->create()`; `Caelrik.` API in JS, Blade, Twig | ✓ | ✓ (Ctrl+Space inside strings) |
| Hover docs for Caelrik classes and their methods (`Grid::make()->caption()`, `$grid->pageSize()`, `fn (Column $c) => $c->searchable()`), with docs links | ✓ | PhpStorm's own PHPDoc popup; *Open Documentation* action |
| Inspections: `FileManagerConnector::run(…, authorized: true)`, removed Material/Tailwind themes (quick fix), secrets as grid columns | ✓ | ✓ |
| `caelrik-theme.json` / `*.caelrik-theme.json`: schema validation and completion | ✓ | ✓ |
| Commands: setup check (`caelrik:check` / `caelrik-check`), publish assets, new theme, theme contrast check, theme build, open docs, insert component | Command Palette → *Caelrik* | Tools → Caelrik UI, and the context menus of theme files |
| Components browser | Explorer → *Caelrik Components* | *Caelrik* tool window |

## Updating from a new Caelrik release

```bash
git clone https://github.com/kivudesign/caelrik ../caelrik
php shared/generate.php ../caelrik "$(git -C ../caelrik describe --tags --always)"
node shared/build.mjs
```

Then rebuild both (below). The generator needs PHP 8.2+; Caelrik's `vendor/` is not needed (framework adapters are described when it is there).

## VS Code

```bash
cd vscode
npm install
npm test                 # runs shared/build.mjs, compiles, unit-tests src/core
npx vsce package --no-dependencies   # → caelrik-ui-<version>.vsix
code --install-extension caelrik-ui-0.1.0.vsix
```

Press F5 in VS Code with the `vscode` folder open to try it in an Extension Development Host. Blade and Twig features need a Blade or Twig language extension (or a `.blade.php` / `.twig` file name). Settings: `caelrik.phpPath`, `caelrik.inspections.enabled`, `caelrik.autoImport`, `caelrik.alwaysShowComponents`.

## PhpStorm

Needs JDK 25 to run Gradle (PhpStorm's bundled JBR works). Builds against PhpStorm 2025.3 by default (downloaded), or against an installed one:

```bash
cd phpstorm
export JAVA_HOME="/c/Program Files/JetBrains/PhpStorm 2025.3.1.1/jbr"
./gradlew buildPlugin -PplatformLocalPath="C:/Program Files/JetBrains/PhpStorm 2025.3.1.1"
# → build/distributions/caelrik-phpstorm-0.1.0.zip: Settings | Plugins | ⚙ | Install Plugin from Disk…
./gradlew test runIde -PplatformLocalPath=…   # unit tests; a sandbox PhpStorm with the plugin
```

Compatible with PhpStorm 2024.3 and later (`pluginSinceBuild=243`). Run `./gradlew verifyPlugin` before publishing to the JetBrains Marketplace.

## Continuous integration and releases

`.github/workflows/ci.yml` runs on every push to `main` and every pull request:

- **Shared data:** runs `node shared/build.mjs` and fails if the committed files under `vscode/data`, `phpstorm/src/main/resources` and so on differ from its output.
- **VS Code:** unit tests, the integration tests in a downloaded VS Code, then `vsce package`. The `.vsix` is kept as the run's `vscode-extension` artifact.
- **PhpStorm:** `./gradlew buildPlugin test` against the PhpStorm of `platformVersion` in `gradle.properties`. The zip is kept as `phpstorm-plugin`, and the test reports as `phpstorm-test-reports`.

To release, set the same version in `vscode/package.json` and `phpstorm/gradle.properties` (`pluginVersion`), commit, then push a tag:

```sh
git tag v0.1.0 && git push origin v0.1.0
```

The tag run also runs `./gradlew verifyPlugin`. It then creates a GitHub release with the `.vsix` and the plugin zip attached. It fails if the tag doesn't match both versions. To run the verifier without releasing, start the workflow by hand from the Actions tab and tick *verify*.

## Publishing

- VS Code Marketplace: `npx vsce publish` (publisher `kivudesign` in `vscode/package.json` must exist). The icon `vscode/images/icon.png` is Caelrik's `site/public/logo.svg` rendered at 256×256; PhpStorm uses the SVG itself as `META-INF/pluginIcon.svg`. Open VSX: `npx ovsx publish`.
- JetBrains Marketplace: `./gradlew publishPlugin` with `PUBLISH_TOKEN`, after a first manual upload.
