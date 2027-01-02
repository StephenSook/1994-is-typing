import org.gradle.api.artifacts.component.ModuleComponentIdentifier
import org.gradle.api.artifacts.result.ResolvedComponentResult
import org.gradle.api.artifacts.result.ResolvedDependencyResult
import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
}

/** Where the servers and our web page are. Empty until the backend is live, and then the app says that it is not connected yet. */
fun address(name: String) = "\"" + (providers.gradleProperty(name).orElse(providers.environmentVariable(name)).getOrElse("")) + "\""

android {
    namespace = "typing1994"
    compileSdk = 37
    buildToolsVersion = "36.0.0"
    defaultConfig {
        applicationId = "app.typing1994.phone"
        minSdk = 29
        targetSdk = 36
        versionCode = 1
        versionName = "0.1"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        for (name in listOf("BACKEND_URL", "BACKEND_KEY", "GATE_URL", "SITE_URL")) buildConfigField("String", name, address(name))
    }
    buildFeatures { compose = true; buildConfig = true }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    buildTypes {
        debug { applicationIdSuffix = ".debug" }
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard.pro")
            // No signing here. The owner keeps the key.
        }
    }
    // The person may choose a language in the app, so every download has all of them.
    bundle { language { enableSplit = false } }
    testOptions { unitTests { isIncludeAndroidResources = true } }
    lint { abortOnError = true; checkReleaseBuilds = true; disable += setOf("GradleDependency", "NewerVersionAvailable", "AndroidGradlePluginVersion", "OldTargetApi", "ModifierParameter") }
    packaging { resources.excludes += setOf("META-INF/{AL2.0,LGPL2.1}", "DebugProbesKt.bin") }
}

kotlin { compilerOptions { jvmTarget = JvmTarget.JVM_17; allWarningsAsErrors = true } }

/** The letters of the old screen and their pictures have one home, the web app. They are copied in when the app is built. */
abstract class OldScreenFiles : DefaultTask() {
    @get:InputFiles @get:PathSensitive(PathSensitivity.NAME_ONLY) abstract val from: ConfigurableFileCollection
    @get:OutputDirectory abstract val to: DirectoryProperty
    @TaskAction fun copy() {
        val folder = to.get().asFile
        folder.deleteRecursively()
        for (file in from.files) file.copyTo(folder.resolve(file.name))
    }
}
val web = rootDir.resolve("../web")
val oldScreenFiles = tasks.register<OldScreenFiles>("oldScreenFiles") {
    from.from(web.resolve("src/look/crt/letters.json"), listOf("spleen-8x16.png", "spleen-12x24.png", "spleen-16x32.png", "SPLEEN-LICENSE.txt", "INSTRUMENT-SANS-LICENSE.txt").map { web.resolve("public/fonts/$it") })
}
/** The notices of everything in the app, for the screen with the licences. A package that licences/packages.txt does not name stops the build. */
abstract class Licences : DefaultTask() {
    @get:Input abstract val packages: SetProperty<String>
    @get:InputDirectory @get:PathSensitive(PathSensitivity.RELATIVE) abstract val from: DirectoryProperty
    /** What lies in the app and comes from no package. */
    @get:InputFiles @get:PathSensitive(PathSensitivity.NAME_ONLY) abstract val more: ConfigurableFileCollection
    @get:OutputDirectory abstract val to: DirectoryProperty
    @TaskAction fun write() {
        val folder = from.get().asFile
        val known = folder.resolve("packages.txt").readLines().filter { it.isNotBlank() && !it.startsWith("#") }.map { it.split(" ") }.associate { it[0] to it.drop(1) }
        val under = packages.get().sorted().groupBy { name -> known.keys.filter { name.startsWith(it) }.maxByOrNull { it.length }?.let(known::getValue) }
        under[null]?.let { throw GradleException("No notice for $it. Read the licence of each and name it in apps/android/licences/packages.txt.") }
        val texts = under.keys.filterNotNull().flatten().distinct().associateWith { text -> under.filterKeys { text in it!! }.values.flatten().sorted().joinToString("\n") + "\n\n" + folder.resolve(text).readText().trim() }
        to.get().asFile.resolve("licences.txt").writeText((texts.values + more.files.map { it.readText().trim() }).joinToString("\n\n\n") + "\n")
    }
}
/** Every package that stands behind this one, also over others. */
fun names(root: ResolvedComponentResult): Set<String> {
    val (all, next) = mutableSetOf(root) to ArrayDeque(listOf(root))
    while (next.isNotEmpty()) for (to in next.removeFirst().dependencies) if (to is ResolvedDependencyResult && all.add(to.selected)) next += to.selected
    return all.mapNotNull { it.id as? ModuleComponentIdentifier }.map { "${it.group}:${it.module}" }.toSet()
}
androidComponents {
    onVariants { v ->
        v.sources.assets?.addGeneratedSourceDirectory(oldScreenFiles, OldScreenFiles::to)
        val licences = tasks.register<Licences>("licences${v.name.replaceFirstChar(Char::uppercase)}") {
            packages.set(v.runtimeConfiguration.incoming.resolutionResult.rootComponent.map { root -> names(root) })
            from.set(rootDir.resolve("licences"))
            more.from(listOf("SPLEEN-LICENSE.txt", "INSTRUMENT-SANS-LICENSE.txt").map { web.resolve("public/fonts/$it") })
        }
        v.sources.assets?.addGeneratedSourceDirectory(licences, Licences::to)
    }
}

val recorded = rootDir.resolve("../../packages/contract/recorded")
// What happened, and what every client has to say then. The page and the iPhone answer the same files.
val stories = rootDir.resolve("../../packages/contract/stories")
tasks.withType<Test>().configureEach {
    // Another number of random days is another run. Without this Gradle would take the last green one from its cache.
    for (name in listOf("RUNS", "FIRST", "SEED", "TALK")) inputs.property(name, providers.environmentVariable(name).orElse(""))
    inputs.dir(recorded)
    systemProperty("recorded", recorded.canonicalPath)
    inputs.dir(stories)
    inputs.file(rootDir.resolve("../stories.json"))
    systemProperty("stories", stories.canonicalPath)
    inputs.dir(rootDir.resolve("testshop"))
    systemProperty("testshop", rootDir.resolve("testshop").path)
    systemProperty("pictures", layout.buildDirectory.dir("pictures").get().asFile.path)
    maxHeapSize = "2g"
    testLogging { events("failed"); exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.SHORT }
}

dependencies {
    implementation(project(":core"))
    implementation(platform(libs.compose.bom))
    implementation(libs.compose.ui)
    implementation(libs.compose.foundation)
    implementation(libs.compose.ripple)
    implementation(libs.activity.compose)
    implementation(libs.core.ktx)
    implementation(libs.lifecycle.compose)
    implementation(libs.coroutines.android)
    implementation(libs.work)
    implementation(libs.camera.camera2)
    implementation(libs.camera.lifecycle)
    implementation(libs.camera.view)
    implementation(libs.zxing.cpp)
    implementation(libs.okhttp)
    debugImplementation(platform(libs.compose.bom))
    debugImplementation(libs.compose.ui.test.manifest)

    testImplementation(platform(libs.compose.bom))
    testImplementation(libs.junit)
    testImplementation(libs.robolectric)
    testImplementation(libs.compose.ui.test)
    testImplementation(libs.test.ext)
    testImplementation(libs.work.testing)
    testImplementation(libs.coroutines.test)

    androidTestImplementation(platform(libs.compose.bom))
    androidTestImplementation(libs.compose.ui.test)
    androidTestImplementation(libs.test.runner)
    androidTestImplementation(libs.test.ext)
    androidTestImplementation(libs.zxing.core)
}
