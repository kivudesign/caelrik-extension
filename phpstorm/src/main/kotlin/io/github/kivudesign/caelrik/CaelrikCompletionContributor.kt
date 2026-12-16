package io.github.kivudesign.caelrik

import com.intellij.codeInsight.completion.CompletionContributor
import com.intellij.codeInsight.completion.CompletionParameters
import com.intellij.codeInsight.completion.CompletionProvider
import com.intellij.codeInsight.completion.CompletionResultSet
import com.intellij.codeInsight.completion.CompletionType
import com.intellij.codeInsight.completion.InsertHandler
import com.intellij.codeInsight.lookup.LookupElement
import com.intellij.codeInsight.lookup.LookupElementBuilder
import com.intellij.icons.AllIcons
import com.intellij.patterns.PlatformPatterns
import com.intellij.util.ProcessingContext

/**
 * Theme tokens, modes and shadows in Theme calls, component names in ComponentRegistry calls, and
 * the window.Caelrik API in JavaScript, Blade and Twig. Snippets are live templates (Caelrik group).
 */
class CaelrikCompletionContributor : CompletionContributor() {
    init {
        extend(CompletionType.BASIC, PlatformPatterns.psiElement(), object : CompletionProvider<CompletionParameters>() {
            override fun addCompletions(parameters: CompletionParameters, context: ProcessingContext, result: CompletionResultSet) {
                val scope = Scope.of(parameters.originalFile.name) ?: return
                val document = parameters.editor.document
                val offset = parameters.offset
                val lineStart = document.getLineStartOffset(document.getLineNumber(offset))
                val linePrefix = document.charsSequence.subSequence(lineStart, offset).toString()
                val ctx = completionContext(linePrefix, scope) ?: return
                val out = result.withPrefixMatcher(ctx.prefix)
                items(ctx.kind).forEach(out::addElement)
                if (ctx.kind != CompletionKind.JS) out.stopHere()
            }
        })
    }

    private fun items(kind: CompletionKind): List<LookupElement> {
        val theme = Caelrik.data.theme
        fun values(list: List<String>, type: String) = list.map {
            LookupElementBuilder.create(it).withTypeText(type).withIcon(AllIcons.Nodes.Enum)
        }
        return when (kind) {
            CompletionKind.TOKENS -> values(theme.tokens, "theme token")
            CompletionKind.MODES -> values(theme.modes, "color mode")
            CompletionKind.SHADOWS -> values(theme.shadows, "shadow")
            CompletionKind.PRESETS -> values(listOf("bootstrap"), "theme preset")
            CompletionKind.COMPONENTS -> Caelrik.data.components.map {
                LookupElementBuilder.create(it.name).withTypeText(it.`class`).withTailText("  " + it.summary.take(60), true).withIcon(AllIcons.Nodes.Class)
            }
            CompletionKind.JS -> Caelrik.data.jsApi.map { fn ->
                LookupElementBuilder.create(fn.name)
                    .withTailText(fn.signature.removePrefix(fn.name), true)
                    .withTypeText("Caelrik")
                    .withIcon(AllIcons.Nodes.Function)
                    .withInsertHandler(PARENS)
            }
        }
    }

    private companion object {
        /** name → name(|) */
        val PARENS = InsertHandler<LookupElement> { ctx, _ ->
            val doc = ctx.document
            if (ctx.tailOffset >= doc.textLength || doc.charsSequence[ctx.tailOffset] != '(') {
                doc.insertString(ctx.tailOffset, "()")
                ctx.editor.caretModel.moveToOffset(ctx.tailOffset - 1)
            }
        }
    }
}
