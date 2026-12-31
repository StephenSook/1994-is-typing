import org.jetbrains.kotlin.gradle.dsl.JvmTarget

// crates/mobile for Android. ./scripts/mobile-core writes the libraries and the Kotlin side into build-core/.
plugins { id("com.android.library") }

android {
    namespace = "typing1994.oldscreen"
    compileSdk = 37
    buildToolsVersion = "36.0.0"
    defaultConfig {
        minSdk = 29
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        consumerProguardFiles("consumer.pro")
        ndk { abiFilters += setOf("arm64-v8a", "x86_64") }
    }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    // The speed and the size of a debug build say nothing, so the tests take the release one.
    testBuildType = "release"
    buildTypes { release { signingConfig = signingConfigs.getByName("debug") } }
    sourceSets {
        getByName("main") {
            kotlin.directories += "build-core/kotlin"
            jniLibs.directories += "build-core/jniLibs"
        }
        // The same tests run on a computer and on a phone.
        for (name in listOf("test", "androidTest")) getByName(name) {
            kotlin.directories += "src/check/kotlin"
            resources.directories += "build-core/pictures"
        }
    }
    testOptions { unitTests { isReturnDefaultValues = true } }
}

kotlin { compilerOptions { jvmTarget = JvmTarget.JVM_17 } }

tasks.withType<Test>().configureEach {
    systemProperty("jna.library.path", projectDir.resolve("build-core/host").path)
    inputs.dir(projectDir.resolve("build-core/host"))
    testLogging { events("passed", "failed"); exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.SHORT }
}

dependencies {
    implementation("${libs.jna.get()}@aar")
    // The generated code names it.
    compileOnly(libs.annotation)
    testImplementation(libs.jna)
    testImplementation(project(":core"))
    testImplementation(libs.junit)
    androidTestImplementation(project(":core"))
    androidTestImplementation(libs.test.runner)
    androidTestImplementation(libs.test.ext)
}
