package io.github.kivudesign.caelrik

import com.intellij.codeInsight.template.impl.TemplateManagerImpl
import com.intellij.codeInsight.template.impl.TemplateSettings
import com.intellij.lang.annotation.HighlightSeverity
import com.intellij.openapi.actionSystem.IdeActions
import com.intellij.testFramework.fixtures.BasePlatformTestCase

/** The plugin inside a headless PhpStorm: what plugin.xml registers, working on real files. */
class CaelrikPluginTest : BasePlatformTestCase() {
    fun testInspectionReportsAndFixes() {
        myFixture.enableInspections(CaelrikInspection())
        myFixture.configureByText(
            "index.php",
            "<?php\nFileManagerConnector::run(\$config, authorized: true);\necho Assets::tags('/assets', theme: 'material');\n",
        )
        val problems = myFixture.doHighlighting().filter { it.description?.contains("Caelrik") == true || it.description?.contains("authorized") == true }
        assertEquals(problems.joinToString { it.description }, 2, problems.size)
        assertTrue(problems.any { it.severity == HighlightSeverity.ERROR && it.text == ", theme: 'material'" })
        assertTrue(problems.any { it.severity == HighlightSeverity.WARNING && it.text == "true" })

        myFixture.editor.caretModel.moveToOffset(myFixture.editor.document.text.indexOf("theme:"))
        myFixture.launchAction(myFixture.findSingleIntention("Remove the theme argument"))
        assertEquals(
            "<?php\nFileManagerConnector::run(\$config, authorized: true);\necho Assets::tags('/assets');\n",
            myFixture.editor.document.text,
        )
    }

    fun testInspectionInBlade() {
        myFixture.enableInspections(CaelrikInspection())
        myFixture.configureByText("layout.blade.php", "<html><head><x-caelrik-assets theme=\"tailwind\" /></head></html>\n")
        val problems = myFixture.doHighlighting().filter { it.severity == HighlightSeverity.ERROR && it.description.contains("0.2.0") }
        assertEquals(1, problems.size)
    }

    fun testThemeTokenCompletion() {
        myFixture.configureByText("theme.php", "<?php\n\$theme->color('dark', 'prim<caret>');\n")
        myFixture.completeBasic()
        val items = myFixture.lookupElementStrings ?: emptyList()
        assertTrue(items.toString(), items.containsAll(listOf("primary", "primaryHover")))
    }

    fun testJsApiCompletion() {
        myFixture.configureByText("app.js", "Caelrik.updateC<caret>\n")
        val items = myFixture.completeBasic()
        // A single match is inserted at once; else it is among those offered.
        if (items == null) {
            assertTrue(myFixture.editor.document.text, myFixture.editor.document.text.startsWith("Caelrik.updateChart()"))
        } else {
            assertTrue(myFixture.lookupElementStrings.toString(), myFixture.lookupElementStrings!!.contains("updateChart"))
        }
    }

    fun testLiveTemplatesAreLoaded() {
        val settings = TemplateSettings.getInstance()
        assertNotNull(settings.getTemplate("cael-grid", "Caelrik"))
        assertNotNull(settings.getTemplate("cael-filemanager-connector", "Caelrik"))
        assertNotNull(settings.getTemplate("cael-assets-blade", "Caelrik"))
        assertEquals(79, settings.templates.count { it.groupName == "Caelrik" })
    }

    fun testComponentTemplateExpandsWithImport() {
        TemplateManagerImpl.setTemplateTesting(testRootDisposable)
        myFixture.configureByText("Page.php", "<?php\n\nnamespace App;\n\ncael-grid<caret>\n")
        myFixture.performEditorAction(IdeActions.ACTION_EXPAND_LIVE_TEMPLATE_BY_TAB)
        TemplateManagerImpl.getTemplateState(myFixture.editor)?.gotoEnd(false)
        val text = myFixture.editor.document.text
        assertTrue(text, text.contains("use Caelrik\\Ui\\Components\\Grid;"))
        assertTrue(text, text.contains("\$grid = Grid::make('grid');"))
    }

    fun testTemplateKeepsFqnWhenTheNameIsTaken() {
        TemplateManagerImpl.setTemplateTesting(testRootDisposable)
        myFixture.configureByText("Page.php", "<?php\n\nnamespace App;\n\nuse Other\\Grid;\n\ncael-grid<caret>\n")
        myFixture.performEditorAction(IdeActions.ACTION_EXPAND_LIVE_TEMPLATE_BY_TAB)
        TemplateManagerImpl.getTemplateState(myFixture.editor)?.gotoEnd(false)
        val text = myFixture.editor.document.text
        assertTrue(text, text.contains("\$grid = \\Caelrik\\Ui\\Components\\Grid::make('grid');"))
        assertFalse(text, text.contains("use Caelrik"))
    }

    fun testPatternTemplateImportsEveryClass() {
        TemplateManagerImpl.setTemplateTesting(testRootDisposable)
        myFixture.configureByText("upload.php", "<?php\n\ncael-upload-endpoint<caret>\n")
        myFixture.performEditorAction(IdeActions.ACTION_EXPAND_LIVE_TEMPLATE_BY_TAB)
        TemplateManagerImpl.getTemplateState(myFixture.editor)?.gotoEnd(false)
        val text = myFixture.editor.document.text
        for (c in listOf("UploadHandler", "UploadRules", "UploadedFile", "UploadException")) {
            assertTrue(text, text.contains("use Caelrik\\Ui\\Upload\\$c;"))
        }
        assertFalse(text, text.contains("\\Caelrik\\Ui\\Upload\\UploadHandler("))
        assertTrue(text, text.contains("new UploadHandler(UploadRules::images()"))
    }

    fun testThemeSchemaIsAppliedToThemeFiles() {
        assertTrue(CaelrikThemeSchemaFactory.isThemeFile("acme.caelrik-theme.json"))
        val providers = com.jetbrains.jsonSchema.extension.JsonSchemaProviderFactory.EP_NAME.extensionList.filterIsInstance<CaelrikThemeSchemaFactory>()
        assertEquals(1, providers.size)
        val provider = providers.single().getProviders(project).single()
        assertTrue(provider.isAvailable(com.intellij.testFramework.LightVirtualFile("acme.caelrik-theme.json")))
        assertFalse(provider.isAvailable(com.intellij.testFramework.LightVirtualFile("theme.json")))
        assertNotNull(javaClass.getResource("/caelrik/theme.schema.json"))
    }
}
