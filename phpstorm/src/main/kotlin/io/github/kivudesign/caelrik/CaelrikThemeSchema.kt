package io.github.kivudesign.caelrik

import com.intellij.openapi.project.Project
import com.intellij.openapi.vfs.VirtualFile
import com.jetbrains.jsonSchema.extension.JsonSchemaFileProvider
import com.jetbrains.jsonSchema.extension.JsonSchemaProviderFactory
import com.jetbrains.jsonSchema.extension.SchemaType

/** Validates and completes Caelrik theme files: caelrik-theme.json and *.caelrik-theme.json. */
class CaelrikThemeSchemaFactory : JsonSchemaProviderFactory {
    override fun getProviders(project: Project): List<JsonSchemaFileProvider> = listOf(Provider)

    private object Provider : JsonSchemaFileProvider {
        override fun isAvailable(file: VirtualFile): Boolean = isThemeFile(file.name)

        override fun getName(): String = "Caelrik UI theme"

        override fun getSchemaFile(): VirtualFile? =
            JsonSchemaProviderFactory.getResourceFile(CaelrikThemeSchemaFactory::class.java, "/caelrik/theme.schema.json")

        override fun getSchemaType(): SchemaType = SchemaType.embeddedSchema
    }

    companion object {
        fun isThemeFile(name: String): Boolean = name == "caelrik-theme.json" || name.endsWith(".caelrik-theme.json")
    }
}
