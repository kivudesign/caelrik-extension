package io.github.kivudesign.caelrik

import com.intellij.codeInspection.InspectionManager
import com.intellij.codeInspection.LocalInspectionTool
import com.intellij.codeInspection.LocalQuickFix
import com.intellij.codeInspection.ProblemDescriptor
import com.intellij.codeInspection.ProblemHighlightType
import com.intellij.openapi.project.Project
import com.intellij.openapi.util.TextRange
import com.intellij.psi.PsiDocumentManager
import com.intellij.psi.PsiFile

/**
 * The shared rules (shared/rules.json): an unconditional file manager authorization, a removed
 * theme, a secret declared as a grid column. Text based, so it works in PHP, Blade and Twig alike.
 */
class CaelrikInspection : LocalInspectionTool() {
    override fun checkFile(file: PsiFile, manager: InspectionManager, isOnTheFly: Boolean): Array<ProblemDescriptor>? {
        // A Blade or Twig file has several trees (template, HTML, PHP): check the file once.
        if (file.viewProvider.baseLanguage != file.language) return null
        val scope = Scope.of(file.name) ?: return null
        if (scope == Scope.JS) return null
        val problems = findProblems(file.viewProvider.contents, scope, Caelrik.rules)
        if (problems.isEmpty()) return null
        return problems.map { p ->
            val type = when (p.rule.severity) {
                "error" -> ProblemHighlightType.GENERIC_ERROR
                "info" -> ProblemHighlightType.WEAK_WARNING
                else -> ProblemHighlightType.WARNING
            }
            val fixes = p.rule.fix?.let { arrayOf<LocalQuickFix>(ReplaceFix(it.title, it.text)) } ?: LocalQuickFix.EMPTY_ARRAY
            manager.createProblemDescriptor(file, TextRange(p.start, p.end), p.rule.message, type, isOnTheFly, *fixes)
        }.toTypedArray()
    }

    private class ReplaceFix(private val title: String, private val text: String) : LocalQuickFix {
        override fun getFamilyName(): String = title

        override fun applyFix(project: Project, descriptor: ProblemDescriptor) {
            val element = descriptor.psiElement ?: return
            val file = element.containingFile ?: return
            val document = PsiDocumentManager.getInstance(project).getDocument(file) ?: return
            val range = descriptor.textRangeInElement.shiftRight(element.textRange.startOffset)
            document.replaceString(range.startOffset, range.endOffset, text)
            PsiDocumentManager.getInstance(project).commitDocument(document)
        }
    }
}
