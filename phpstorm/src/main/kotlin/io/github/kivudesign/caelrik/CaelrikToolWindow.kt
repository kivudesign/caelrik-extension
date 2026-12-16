package io.github.kivudesign.caelrik

import com.intellij.icons.AllIcons
import com.intellij.ide.BrowserUtil
import com.intellij.openapi.actionSystem.ActionManager
import com.intellij.openapi.actionSystem.ActionUpdateThread
import com.intellij.openapi.actionSystem.AnActionEvent
import com.intellij.openapi.actionSystem.DefaultActionGroup
import com.intellij.openapi.fileEditor.FileEditorManager
import com.intellij.openapi.project.DumbAwareAction
import com.intellij.openapi.project.Project
import com.intellij.openapi.ui.SimpleToolWindowPanel
import com.intellij.openapi.wm.ToolWindow
import com.intellij.openapi.wm.ToolWindowFactory
import com.intellij.ui.ColoredListCellRenderer
import com.intellij.ui.DoubleClickListener
import com.intellij.ui.ListSpeedSearch
import com.intellij.ui.SimpleTextAttributes
import com.intellij.ui.components.JBList
import com.intellij.ui.components.JBScrollPane
import com.intellij.ui.content.ContentFactory
import java.awt.event.MouseEvent
import javax.swing.JList

/** The Caelrik tool window: every component; double-click inserts it in the PHP file being edited. */
class CaelrikToolWindowFactory : ToolWindowFactory {
    override fun createToolWindowContent(project: Project, toolWindow: ToolWindow) {
        val list = JBList(Caelrik.data.components)
        list.cellRenderer = object : ColoredListCellRenderer<ComponentInfo>() {
            override fun customizeCellRenderer(list: JList<out ComponentInfo>, value: ComponentInfo, index: Int, selected: Boolean, hasFocus: Boolean) {
                icon = AllIcons.Nodes.Class
                append(value.`class`)
                append("  " + value.name, SimpleTextAttributes.GRAYED_ATTRIBUTES)
                toolTipText = "<html>" + classHtml(value) + "</html>"
            }
        }
        ListSpeedSearch.installOn(list) { it.`class` }

        fun insertSelected() {
            val component = list.selectedValue ?: return
            val editor = FileEditorManager.getInstance(project).selectedTextEditor
            val file = editor?.virtualFile
            if (editor == null || file == null || Scope.of(file.name) != Scope.PHP) {
                notify(project, "Open a PHP file to insert ${component.`class`} into.")
                return
            }
            insertComponent(project, editor, component)
        }

        object : DoubleClickListener() {
            override fun onDoubleClick(event: MouseEvent): Boolean {
                insertSelected()
                return true
            }
        }.installOn(list)

        val actions = DefaultActionGroup(
            object : DumbAwareAction("Insert", "Insert the component in the PHP file being edited", AllIcons.General.Add) {
                override fun getActionUpdateThread() = ActionUpdateThread.EDT
                override fun update(e: AnActionEvent) { e.presentation.isEnabled = list.selectedValue != null }
                override fun actionPerformed(e: AnActionEvent) = insertSelected()
            },
            object : DumbAwareAction("Documentation", "Open the component's documentation", AllIcons.Actions.Help) {
                override fun getActionUpdateThread() = ActionUpdateThread.EDT
                override fun update(e: AnActionEvent) { e.presentation.isEnabled = list.selectedValue != null }
                override fun actionPerformed(e: AnActionEvent) { list.selectedValue?.let { BrowserUtil.browse(it.docs) } }
            },
        )
        val panel = SimpleToolWindowPanel(true, true)
        val toolbar = ActionManager.getInstance().createActionToolbar("CaelrikComponents", actions, true)
        toolbar.targetComponent = list
        panel.toolbar = toolbar.component
        panel.setContent(JBScrollPane(list))
        toolWindow.contentManager.addContent(ContentFactory.getInstance().createContent(panel, "Components", false))
    }
}
