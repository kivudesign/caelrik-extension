package io.github.kivudesign.caelrik

/**
 * The editor logic, without the IDE: the same rules as the VS Code extension's src/core, so both
 * complete and report alike.
 */
enum class Scope(val id: String) {
    PHP("php"), BLADE("blade"), TWIG("twig"), JS("js");

    companion object {
        fun of(fileName: String): Scope? {
            val name = fileName.lowercase()
            return when {
                name.endsWith(".blade.php") -> BLADE
                name.endsWith(".twig") -> TWIG
                name.endsWith(".php") || name.endsWith(".phtml") -> PHP
                listOf(".js", ".mjs", ".cjs", ".ts", ".jsx", ".tsx", ".vue", ".svelte").any { name.endsWith(it) } -> JS
                else -> null
            }
        }
    }
}

enum class CompletionKind { TOKENS, MODES, SHADOWS, PRESETS, COMPONENTS, JS }

data class CompletionContext(val kind: CompletionKind, val prefix: String)

private val PHP_CONTEXTS = listOf(
    Regex("""->(?:color|rgb)\(\s*['"](?:light|dark)['"]\s*,\s*['"](\w*)$""") to CompletionKind.TOKENS,
    Regex("""->(?:color|rgb|palette)\(\s*['"](\w*)$""") to CompletionKind.MODES,
    Regex("""->shadow\(\s*['"](\w*)$""") to CompletionKind.SHADOWS,
    Regex("""Theme::preset\(\s*['"](\w*)$""") to CompletionKind.PRESETS,
    Regex("""(?:->create|->has|registry\(\)->get)\(\s*['"]([\w-]*)$""") to CompletionKind.COMPONENTS,
)
private val JS_CONTEXT = Regex("""\bCaelrik\.(\w*)$""")

/** What to complete at the end of this line prefix. */
fun completionContext(linePrefix: String, scope: Scope): CompletionContext? {
    if (scope != Scope.PHP) {
        JS_CONTEXT.find(linePrefix)?.let { return CompletionContext(CompletionKind.JS, it.groupValues[1]) }
        if (scope == Scope.JS) return null
    }
    for ((re, kind) in PHP_CONTEXTS) {
        re.find(linePrefix)?.let { return CompletionContext(kind, it.groupValues[1]) }
    }
    return null
}

data class Problem(val rule: Rule, val start: Int, val end: Int)

private val MAY_MATCH = Regex("""FileManagerConnector|Assets::tags|caelrik_assets|x-caelrik-assets|->column|Column::make""")

/** The problems the shared rules find in a file's text. */
fun findProblems(text: CharSequence, scope: Scope, rules: List<Rule>): List<Problem> {
    if (!MAY_MATCH.containsMatchIn(text)) return emptyList()
    val problems = mutableListOf<Problem>()
    for (rule in rules) {
        if (scope.id !in rule.scopes) continue
        for (pattern in rule.compiledPatterns()) {
            val m = pattern.matcher(text)
            while (m.find()) {
                if (m.start("target") >= 0) problems += Problem(rule, m.start("target"), m.end("target"))
            }
        }
    }
    return problems
}

/** The Caelrik class a short name refers to in this file: its use statement, else the Caelrik one. */
fun classAt(text: CharSequence, short: String): ClassInfo? {
    val use = Regex("""(?m)^use\s+\\?([\w\\]+\\$short)\s*;""").find(text)
    if (use != null) {
        return (Caelrik.data.components + Caelrik.data.classes).firstOrNull { it.fqcn == use.groupValues[1] }
    }
    return if (text.contains("Caelrik\\Ui\\")) Caelrik.byShortName[short] else null
}

fun classHtml(c: ClassInfo): String {
    val make = c.methods.firstOrNull { it.name == "make" }
    val sb = StringBuilder("<b>${esc(c.`class`)}</b> <code>${esc(c.fqcn)}</code>")
    if (c.summary.isNotEmpty()) sb.append("<p>").append(esc(c.summary)).append("</p>")
    if (make != null) sb.append("<pre>").append(esc(c.`class` + "::" + make.signature)).append("</pre>")
    return sb.toString()
}

fun esc(s: String): String = s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
