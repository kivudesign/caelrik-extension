package io.github.kivudesign.caelrik

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

class CaelrikLogicTest {
    @Test
    fun `data loads with every component and its docs`() {
        assertEquals(48, Caelrik.data.components.size)
        assertTrue(Caelrik.data.components.all { it.docs.startsWith("https://kivudesign.github.io/caelrik/") && it.name.isNotEmpty() })
        assertTrue(Caelrik.byShortName.getValue("Column").methods.any { it.name == "searchable" })
    }

    @Test
    fun `rules find problems with exact ranges`() {
        val text = "<?php\nFileManagerConnector::run(FileManagerConfig::local(base_path('f'), UploadRules::documents()), authorized: true);\n"
        val p = findProblems(text, Scope.PHP, Caelrik.rules).single()
        assertEquals("filemanager-authorized-true", p.rule.id)
        assertEquals("true", text.substring(p.start, p.end))

        val blade = """<x-caelrik-assets theme="material" custom-theme="/a.css" />"""
        val q = findProblems(blade, Scope.BLADE, Caelrik.rules).single()
        assertEquals(""" theme="material"""", blade.substring(q.start, q.end))

        val twig = "{{ caelrik_assets(theme: 'tailwind', customTheme: '/a.css') }}"
        assertEquals("theme: 'tailwind', ", findProblems(twig, Scope.TWIG, Caelrik.rules).single().let { twig.substring(it.start, it.end) })

        assertTrue(findProblems("Assets::tags('/assets')", Scope.PHP, Caelrik.rules).isEmpty())
        assertEquals("secret-column", findProblems("->column('api_token')", Scope.PHP, Caelrik.rules).single().rule.id)
    }

    @Test
    fun `completion contexts`() {
        assertEquals(CompletionContext(CompletionKind.TOKENS, "prim"), completionContext("\$t->color('dark', 'prim", Scope.PHP))
        assertEquals(CompletionContext(CompletionKind.MODES, ""), completionContext("\$t->color('", Scope.PHP))
        assertEquals(CompletionContext(CompletionKind.COMPONENTS, "gr"), completionContext("\$registry->create('gr", Scope.PHP))
        assertEquals(CompletionContext(CompletionKind.JS, "upd"), completionContext("  Caelrik.upd", Scope.JS))
        assertNull(completionContext("Caelrik.upd", Scope.PHP))
    }

    @Test
    fun `scopes and classes`() {
        assertEquals(Scope.BLADE, Scope.of("welcome.blade.php"))
        assertEquals(Scope.TWIG, Scope.of("base.html.twig"))
        assertNull(Scope.of("README.md"))
        assertEquals("Caelrik\\Ui\\Components\\Grid", classAt("<?php\nuse Caelrik\\Ui\\Components\\Grid;\n", "Grid")?.fqcn)
        assertNull(classAt("<?php\nuse Other\\Grid;\n", "Grid"))
    }
}
