pluginManagement {
    repositories {
        google { content { includeGroupByRegex("com\\.android.*|com\\.google.*|androidx.*") } }
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode = RepositoriesMode.FAIL_ON_PROJECT_REPOS
    repositories {
        google { content { includeGroupByRegex("com\\.android.*|com\\.google.*|androidx.*") } }
        mavenCentral()
    }
}
rootProject.name = "typing1994"
include(":core", ":app")
// The camera reader of old screens. It is there only after `./scripts/mobile-core android` (or host), and the app does not use it yet.
if (rootDir.resolve("oldscreen/build-core/kotlin").isDirectory) include(":oldscreen")
