package io.github.kivudesign.caelrik

import com.intellij.openapi.components.BaseState
import com.intellij.openapi.components.Service
import com.intellij.openapi.components.SimplePersistentStateComponent
import com.intellij.openapi.components.State
import com.intellij.openapi.components.Storage
import com.intellij.openapi.components.service
import com.intellij.openapi.options.BoundConfigurable
import com.intellij.openapi.ui.DialogPanel
import com.intellij.ui.dsl.builder.AlignX
import com.intellij.ui.dsl.builder.bindText
import com.intellij.ui.dsl.builder.panel

@Service(Service.Level.APP)
@State(name = "CaelrikSettings", storages = [Storage("caelrik.xml")])
class CaelrikSettings : SimplePersistentStateComponent<CaelrikSettings.Options>(Options()) {
    class Options : BaseState() {
        var phpPath by string("php")
    }

    val php: String get() = state.phpPath?.takeIf { it.isNotBlank() } ?: "php"

    companion object {
        fun get(): CaelrikSettings = service()
    }
}

/** Settings | Tools | Caelrik UI */
class CaelrikConfigurable : BoundConfigurable("Caelrik UI") {
    override fun createPanel(): DialogPanel = panel {
        val options = CaelrikSettings.get().state
        row("PHP executable:") {
            textField()
                .bindText({ options.phpPath ?: "php" }, { options.phpPath = it })
                .align(AlignX.FILL)
                .comment("Runs caelrik-check, caelrik-theme, artisan and bin/console.")
        }
    }
}
