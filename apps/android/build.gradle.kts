plugins {
    alias(libs.plugins.android.application) apply false
    alias(libs.plugins.kotlin.jvm) apply false
    alias(libs.plugins.kotlin.compose) apply false
    alias(libs.plugins.kotlin.serialization) apply false
}

// Every version is written down in gradle.lockfile. A new one needs `./gradlew resolveAll --write-locks`.
subprojects {
    dependencyLocking { lockAllConfigurations() }
    tasks.register("resolveAll") {
        description = "Resolves every configuration, so that the lock file is complete."
        notCompatibleWithConfigurationCache("it walks the configurations")
        doLast { configurations.filter { it.isCanBeResolved }.forEach { it.incoming.artifactView { lenient(true) }.files.files } }
    }
}
