package io.github.kivudesign.caelrik

import com.google.gson.Gson
import java.util.regex.Pattern

/** What shared/build.mjs writes into resources/caelrik: the same data the VS Code extension reads. */
class MethodInfo(
    val name: String = "",
    val static: Boolean = false,
    val signature: String = "",
    val summary: String = "",
    val params: Map<String, String>? = null,
)

open class ClassInfo(
    val `class`: String = "",
    val fqcn: String = "",
    val summary: String = "",
    val methods: List<MethodInfo> = emptyList(),
    val docs: String = "",
)

class ComponentInfo : ClassInfo() {
    val name: String = ""
}

class JsFunction(val name: String = "", val signature: String = "", val summary: String = "")

class ThemeInfo(
    val tokens: List<String> = emptyList(),
    val modes: List<String> = emptyList(),
    val shadows: List<String> = emptyList(),
)

class CaelrikJson(
    val docsBase: String = "",
    val components: List<ComponentInfo> = emptyList(),
    val classes: List<ClassInfo> = emptyList(),
    val theme: ThemeInfo = ThemeInfo(),
    val jsApi: List<JsFunction> = emptyList(),
)

class Fix(val title: String = "", val text: String = "")

class Rule(
    val id: String = "",
    val severity: String = "warning",
    val scopes: List<String> = emptyList(),
    val message: String = "",
    val fix: Fix? = null,
    val patterns: List<String> = emptyList(),
) {
    @Transient
    private var compiled: List<Pattern>? = null

    fun compiledPatterns(): List<Pattern> = compiled ?: patterns.map { Pattern.compile(it) }.also { compiled = it }
}

private class RulesJson(val rules: List<Rule> = emptyList())

object Caelrik {
    private fun resource(name: String): String =
        Caelrik::class.java.getResourceAsStream("/caelrik/$name")!!.use { it.readBytes().toString(Charsets.UTF_8) }

    val data: CaelrikJson by lazy { Gson().fromJson(resource("caelrik.json"), CaelrikJson::class.java) }

    val rules: List<Rule> by lazy { Gson().fromJson(resource("rules.json"), RulesJson::class.java).rules }

    val preset: String by lazy { resource("theme.preset.json") }

    /** Every class, components first, by short name. */
    val byShortName: Map<String, ClassInfo> by lazy {
        val map = LinkedHashMap<String, ClassInfo>()
        (data.components + data.classes).forEach { map.putIfAbsent(it.`class`, it) }
        map
    }
}
