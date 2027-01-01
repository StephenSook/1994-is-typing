import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    alias(libs.plugins.kotlin.jvm)
    alias(libs.plugins.kotlin.serialization)
}

java { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
kotlin { compilerOptions { jvmTarget = JvmTarget.JVM_17; allWarningsAsErrors = true } }

dependencies {
    api(libs.serialization.json)
    api(libs.coroutines.core)
    testImplementation(libs.junit)
    testImplementation(libs.coroutines.test)
}

// The recorded examples are the contract itself. A test that did not see a new one would be worth nothing.
val recorded = rootDir.resolve("../../packages/contract/recorded")
// What happened, and what every client has to say then. The page and the iPhone answer the same files.
val stories = rootDir.resolve("../../packages/contract/stories")
// The form that the app carries must be the one that was proven on the running program.
val programs = rootDir.resolve("../../programs")
tasks.test {
    // Another number of random days is another run. Without this Gradle would take the last green one from its cache.
    for (name in listOf("WALKS", "WALK_FROM", "TRACE")) inputs.property(name, providers.environmentVariable(name).orElse(""))
    inputs.dir(recorded)
    systemProperty("recorded", recorded.canonicalPath)
    inputs.dir(stories)
    inputs.file(rootDir.resolve("../stories.json"))
    systemProperty("stories", stories.canonicalPath)
    inputs.files(programs.resolve("sccv/form.json"), programs.resolve("sccv/manifest.json"))
    systemProperty("programs", programs.canonicalPath)
    testLogging { events("failed"); exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.SHORT }
}
