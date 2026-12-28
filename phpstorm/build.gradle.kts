import org.jetbrains.intellij.platform.gradle.TestFrameworkType
import org.jetbrains.kotlin.gradle.dsl.JvmTarget
import org.jetbrains.kotlin.gradle.tasks.KotlinCompile

plugins {
    id("org.jetbrains.kotlin.jvm") version "2.5.0"
    id("org.jetbrains.intellij.platform") version "2.20.1"
}

group = "io.github.kivudesign"
version = providers.gradleProperty("pluginVersion").get()

repositories {
    mavenCentral()
    intellijPlatform {
        defaultRepositories()
    }
}

dependencies {
    intellijPlatform {
        // Build against an installed PhpStorm (-PplatformLocalPath=…, or in ~/.gradle/gradle.properties),
        // else download the one of gradle.properties.
        val localPath = providers.gradleProperty("platformLocalPath").orNull
        if (localPath != null) {
            local(localPath)
        } else {
            phpstorm(providers.gradleProperty("platformVersion"))
        }
        bundledPlugins("com.jetbrains.php", "com.intellij.modules.json")
        // Not used by the plugin's code: loaded in tests so .js files are JavaScript.
        testBundledPlugins("JavaScript")
        testFramework(TestFrameworkType.Platform)
    }
    testImplementation(kotlin("test-junit"))
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.opentest4j:opentest4j:1.3.0")
}

java {
    sourceCompatibility = JavaVersion.VERSION_21
    targetCompatibility = JavaVersion.VERSION_21
}

// Bytecode for Java 21, so the plugin also runs on 2024.3–2025.x, whose runtime is Java 21, even
// when built against a newer PhpStorm (whose platform asks for its own Java version).
tasks.withType<KotlinCompile>().configureEach {
    compilerOptions.jvmTarget.set(JvmTarget.JVM_21)
}

intellijPlatform {
    pluginConfiguration {
        ideaVersion {
            sinceBuild = providers.gradleProperty("pluginSinceBuild")
            untilBuild = provider { null }
        }
    }
    pluginVerification {
        ides {
            recommended()
        }
    }
    // ./gradlew publishPlugin, with a token from https://plugins.jetbrains.com/author/me/tokens
    // in PUBLISH_TOKEN. The plugin's first version must be uploaded by hand.
    publishing {
        token = providers.environmentVariable("PUBLISH_TOKEN")
    }
}

// The shared data (components, snippets, rules) is generated into src/main/resources by
// ../shared/build.mjs; run it before building when shared/ changed.
tasks.register<Exec>("generateShared") {
    description = "Regenerates the resources built from ../shared."
    workingDir = rootDir.parentFile
    commandLine("node", "shared/build.mjs")
    isIgnoreExitValue = false
}

tasks.test {
    useJUnit()
}
