package io.github.kivudesign.caelrik

import com.intellij.codeInsight.template.Template
import com.intellij.codeInsight.template.impl.TemplateContext
import com.intellij.codeInsight.template.impl.TemplateImpl
import com.intellij.codeInsight.template.impl.TemplateOptionalProcessor
import com.intellij.openapi.editor.Document
import com.intellij.openapi.editor.Editor
import com.intellij.openapi.editor.RangeMarker
import com.intellij.openapi.project.Project
import com.intellij.openapi.util.TextRange
import com.intellij.psi.PsiDocumentManager
import com.jetbrains.php.codeInsight.PhpCodeInsightUtil
import com.jetbrains.php.lang.psi.PhpGroupUseElement.PhpUseKeyword
import com.jetbrains.php.refactoring.PhpAliasImporter

/**
 * The Caelrik live templates write their classes fully qualified (\Caelrik\Ui\Components\Grid);
 * once one is inserted, this imports each class (use …;) and writes its short name instead, as
 * PhpStorm's Symfony templates do. A class whose short name is taken stays fully qualified.
 */
class CaelrikImportProcessor : TemplateOptionalProcessor {
    override fun processText(project: Project, template: Template, document: Document, templateRange: RangeMarker, editor: Editor) {
        if (!isCaelrik(template) || !templateRange.isValid) return
        val fqns = FQN.findAll(document.getText(templateRange.textRange)).map { it.value }.distinct().toList()
        if (fqns.isEmpty()) return

        val documents = PsiDocumentManager.getInstance(project)
        documents.commitDocument(document)
        val file = documents.getPsiFile(document) ?: return
        val element = file.findElementAt(templateRange.startOffset) ?: return
        val scope = PhpCodeInsightUtil.findScopeForUseOperator(element) ?: return

        val names = HashMap<String, String>()
        for (fqn in fqns) {
            val imported = PhpCodeInsightUtil.findImportedName(scope, fqn, PhpUseKeyword.CLASS)
            if (imported != null) {
                names[fqn] = imported
            } else if (PhpCodeInsightUtil.canImport(scope, fqn, PhpUseKeyword.CLASS)) {
                PhpAliasImporter.insertUseStatement(fqn, scope)
                names[fqn] = fqn.substringAfterLast('\\')
            }
        }
        documents.doPostponedOperationsAndUnblockDocument(document)

        // The use statements moved the template: read its text again, and replace from the end.
        val start = templateRange.startOffset
        FQN.findAll(document.getText(templateRange.textRange)).toList().asReversed().forEach { m ->
            names[m.value]?.let { document.replaceString(start + m.range.first, start + m.range.last + 1, it) }
        }
        documents.commitDocument(document)
    }

    override fun getOptionName(): String = "Import Caelrik classes"

    override fun isEnabled(template: Template): Boolean = isCaelrik(template)

    override fun setEnabled(template: Template, value: Boolean) {}

    override fun isVisible(template: Template, context: TemplateContext): Boolean = false

    private fun isCaelrik(template: Template) = template is TemplateImpl && template.groupName == "Caelrik"

    private companion object {
        val FQN = Regex("""\\Caelrik\\Ui(?:\\\w+)+""")
    }
}

private val RangeMarker.textRange: TextRange get() = TextRange(startOffset, endOffset)
