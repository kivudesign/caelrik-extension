package io.github.kivudesign.caelrik

import com.intellij.codeInsight.template.TemplateManager
import com.intellij.codeInsight.template.impl.TemplateSettings
import com.intellij.execution.ExecutionException
import com.intellij.execution.RunContentExecutor
import com.intellij.execution.configurations.GeneralCommandLine
import com.intellij.execution.process.ColoredProcessHandler
import com.intellij.execution.process.ProcessTerminatedListener
import com.intellij.ide.BrowserUtil
import com.intellij.notification.NotificationGroupManager
import com.intellij.notification.NotificationType
import com.intellij.openapi.actionSystem.ActionUpdateThread
import com.intellij.openapi.actionSystem.AnAction
import com.intellij.openapi.actionSystem.AnActionEvent
import com.intellij.openapi.actionSystem.CommonDataKeys
import com.intellij.openapi.command.WriteCommandAction
import com.intellij.openapi.editor.Editor
import com.intellij.openapi.fileEditor.FileDocumentManager
import com.intellij.openapi.fileEditor.FileEditorManager
import com.intellij.openapi.project.Project
import com.intellij.openapi.project.guessProjectDir
import com.intellij.openapi.ui.Messages
import com.intellij.openapi.ui.popup.JBPopupFactory
import com.intellij.openapi.vfs.VfsUtil
import com.intellij.openapi.vfs.VfsUtilCore
import com.intellij.openapi.vfs.VirtualFile

/** Runs PHP with these arguments in the project folder, in a Run console. */
internal fun runPhp(project: Project, title: String, args: List<String>) {
    val dir = project.guessProjectDir() ?: return
    FileDocumentManager.getInstance().saveAllDocuments()
    val command = GeneralCommandLine(listOf(CaelrikSettings.get().php) + args)
        .withWorkDirectory(dir.path)
        .withCharset(Charsets.UTF_8)
    try {
        val handler = ColoredProcessHandler(command)
        ProcessTerminatedListener.attach(handler)
        RunContentExecutor(project, handler).withTitle("Caelrik: $title").withActivateToolWindow(true).run()
    } catch (e: ExecutionException) {
        notify(project, "Could not run ${command.commandLineString}: ${e.message}. Set the PHP executable in Settings | Tools | Caelrik UI.", NotificationType.ERROR)
    }
}

internal fun notify(project: Project?, message: String, type: NotificationType = NotificationType.WARNING) {
    NotificationGroupManager.getInstance().getNotificationGroup("Caelrik UI").createNotification(message, type).notify(project)
}

private enum class Framework { LARAVEL, SYMFONY, PLAIN }

private fun framework(dir: VirtualFile): Framework = when {
    dir.findChild("artisan") != null -> Framework.LARAVEL
    dir.findFileByRelativePath("bin/console") != null -> Framework.SYMFONY
    else -> Framework.PLAIN
}

/** vendor/bin/<tool>, or bin/<tool> in a checkout of Caelrik itself. */
private fun caelrikBin(dir: VirtualFile, tool: String): String? =
    listOf("vendor/bin/$tool", "bin/$tool").firstOrNull { dir.findFileByRelativePath(it) != null }

abstract class CaelrikAction : AnAction() {
    override fun getActionUpdateThread() = ActionUpdateThread.BGT

    override fun update(e: AnActionEvent) {
        e.presentation.isEnabledAndVisible = e.project != null
    }
}

class SetupCheckAction : CaelrikAction() {
    override fun actionPerformed(e: AnActionEvent) {
        val project = e.project ?: return
        val dir = project.guessProjectDir() ?: return
        when (framework(dir)) {
            Framework.LARAVEL -> runPhp(project, "caelrik:check", listOf("artisan", "caelrik:check"))
            Framework.SYMFONY -> runPhp(project, "caelrik:check", listOf("bin/console", "caelrik:check"))
            Framework.PLAIN -> caelrikBin(dir, "caelrik-check")?.let { runPhp(project, "caelrik-check", listOf(it)) }
                ?: notify(project, "vendor/bin/caelrik-check was not found. Run \"composer require caelrik/ui\" first.", NotificationType.ERROR)
        }
    }
}

class PublishAssetsAction : CaelrikAction() {
    override fun actionPerformed(e: AnActionEvent) {
        val project = e.project ?: return
        val dir = project.guessProjectDir() ?: return
        when (framework(dir)) {
            Framework.LARAVEL -> runPhp(project, "publish assets", listOf("artisan", "vendor:publish", "--tag=caelrik-assets", "--force"))
            Framework.SYMFONY -> runPhp(project, "install assets", listOf("bin/console", "assets:install"))
            Framework.PLAIN -> notify(
                project,
                "Plain PHP: serve vendor/caelrik/ui/public at a URL and pass it to Assets::tags(), or load the assets from the CDN with Assets::tags(Assets::cdnUrl()).",
                NotificationType.INFORMATION,
            )
        }
    }
}

class NewThemeAction : CaelrikAction() {
    override fun actionPerformed(e: AnActionEvent) {
        val project = e.project ?: return
        val dir = project.guessProjectDir() ?: return
        val name = Messages.showInputDialog(project, "The theme's name:", "New Caelrik Theme", null, "Acme", null) ?: return
        if (!Regex("""^[\p{L}\p{N} ._-]{1,60}$""").matches(name)) {
            Messages.showErrorDialog(project, "Letters, digits, spaces, . _ and -; at most 60.", "New Caelrik Theme")
            return
        }
        val slug = name.lowercase().replace(Regex("[^a-z0-9]+"), "-").trim('-').ifEmpty { "theme" }
        val fileName = "$slug.caelrik-theme.json"
        val file = dir.findChild(fileName) ?: WriteCommandAction.writeCommandAction(project).withName("New Caelrik Theme").compute<VirtualFile, RuntimeException> {
            val json = Caelrik.preset.replaceFirst(Regex("\"name\"\\s*:\\s*\"[^\"]*\""), "\"name\": \"${name.replace("\"", "")}\"")
            dir.createChildData(this, fileName).also { VfsUtil.saveText(it, json) }
        }
        FileEditorManager.getInstance(project).openFile(file, true)
    }
}

abstract class ThemeFileAction : CaelrikAction() {
    override fun update(e: AnActionEvent) {
        val file = e.getData(CommonDataKeys.VIRTUAL_FILE)
        e.presentation.isEnabledAndVisible = e.project != null && file != null && CaelrikThemeSchemaFactory.isThemeFile(file.name)
    }

    protected fun target(e: AnActionEvent): Triple<Project, VirtualFile, String>? {
        val project = e.project ?: return null
        val dir = project.guessProjectDir() ?: return null
        val file = e.getData(CommonDataKeys.VIRTUAL_FILE) ?: return null
        val bin = caelrikBin(dir, "caelrik-theme")
        if (bin == null) {
            notify(project, "vendor/bin/caelrik-theme was not found. Run \"composer require caelrik/ui\" first.", NotificationType.ERROR)
            return null
        }
        return Triple(project, file, bin)
    }

    protected fun relative(project: Project, file: VirtualFile): String =
        project.guessProjectDir()?.let { VfsUtilCore.getRelativePath(file, it) } ?: file.path
}

class ThemeCheckAction : ThemeFileAction() {
    override fun actionPerformed(e: AnActionEvent) {
        val (project, file, bin) = target(e) ?: return
        runPhp(project, "theme check", listOf(bin, "check", relative(project, file)))
    }
}

class ThemeBuildAction : ThemeFileAction() {
    override fun actionPerformed(e: AnActionEvent) {
        val (project, file, bin) = target(e) ?: return
        val base = file.name.removeSuffix(".json").removeSuffix(".caelrik-theme").removeSuffix("caelrik-theme").ifEmpty { "theme" }
        val output = Messages.showInputDialog(
            project,
            "Where to write the stylesheet, from the project folder. Load it with customTheme.",
            "Build Theme Stylesheet",
            null,
            "public/css/$base.css",
            null,
        ) ?: return
        runPhp(project, "theme build", listOf(bin, "build", relative(project, file), output))
    }
}

/** The word at the caret, if it is a class name. */
private fun classNameAtCaret(editor: Editor): String? {
    val text = editor.document.charsSequence
    val offset = editor.caretModel.offset
    var start = offset
    var end = offset
    while (start > 0 && Character.isJavaIdentifierPart(text[start - 1])) start--
    while (end < text.length && Character.isJavaIdentifierPart(text[end])) end++
    val word = text.subSequence(start, end).toString()
    return word.takeIf { it.isNotEmpty() && it[0].isUpperCase() }
}

class OpenDocsAction : CaelrikAction() {
    override fun actionPerformed(e: AnActionEvent) {
        val editor = e.getData(CommonDataKeys.EDITOR)
        val atCaret = editor?.let { classNameAtCaret(it) }?.let { classAt(editor.document.charsSequence, it) }
        if (atCaret != null) {
            BrowserUtil.browse(atCaret.docs)
            return
        }
        val all = Caelrik.data.components + Caelrik.data.classes
        chooseClass(e, all, "Caelrik Documentation") { BrowserUtil.browse(it.docs) }
    }
}

class InsertComponentAction : CaelrikAction() {
    override fun update(e: AnActionEvent) {
        val file = e.getData(CommonDataKeys.PSI_FILE)
        e.presentation.isEnabledAndVisible = e.getData(CommonDataKeys.EDITOR) != null && file != null && Scope.of(file.name) == Scope.PHP
    }

    override fun actionPerformed(e: AnActionEvent) {
        val project = e.project ?: return
        val editor = e.getData(CommonDataKeys.EDITOR) ?: return
        chooseClass(e, Caelrik.data.components, "Insert Caelrik Component") { insertComponent(project, editor, it as ComponentInfo) }
    }
}

/** Starts the component's live template (cael-<name>) at the caret: PhpStorm adds the use statement. */
internal fun insertComponent(project: Project, editor: Editor, component: ComponentInfo) {
    val template = TemplateSettings.getInstance().getTemplate("cael-${component.name}", "Caelrik")
    if (template == null) {
        notify(project, "The cael-${component.name} live template is disabled or was removed (Settings | Editor | Live Templates | Caelrik).")
        return
    }
    TemplateManager.getInstance(project).startTemplate(editor, template)
}

private fun chooseClass(e: AnActionEvent, classes: List<ClassInfo>, title: String, chosen: (ClassInfo) -> Unit) {
    val labels = classes.associateBy { "${it.`class`}  —  ${it.fqcn}" }
    JBPopupFactory.getInstance()
        .createPopupChooserBuilder(labels.keys.toList())
        .setTitle(title)
        .setNamerForFiltering { it }
        .setItemChosenCallback { label -> labels[label]?.let(chosen) }
        .createPopup()
        .showInBestPositionFor(e.dataContext)
}
