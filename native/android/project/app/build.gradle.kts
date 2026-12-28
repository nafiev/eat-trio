import java.nio.file.Files

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}
val sourceAssets = providers.gradleProperty("eattrioAssetsDir")
val stagedAssets = layout.buildDirectory.dir("generated/eattrioAssets")
val stageEatTrioAssets by tasks.registering(Sync::class) {
    val rawPath = sourceAssets.orNull ?: throw GradleException("Supply -PeattrioAssetsDir=<absolute path to native web shell>")
    val src = file(rawPath)
    doFirst {
        require(src.isDirectory && listOf("index.html","src/app.js","native-panel.mjs","native-panel.css","native-backup.mjs","native-voice.mjs","native-ai.mjs","native-update.mjs","native-update.css","src/native-calories.mjs","src/nutrition-v2.js","src/nutrition-ui.mjs","src/ingredient-estimate.js","energy-policy.mjs").all { src.resolve(it).isFile }) { "Missing native web shell" }
        require(src.walkTopDown().none { Files.isSymbolicLink(it.toPath()) }) { "Symbolic links are not supported in native assets" }
    }
    from(src) {
        include("index.html", "style.css", "manifest.webmanifest", "native-panel.mjs", "native-panel.css", "native-backup.mjs", "native-voice.mjs", "native-ai.mjs", "native-update.mjs", "native-update.css", "energy-policy.mjs", "src/*.js", "src/**/*.js", "src/*.mjs", "src/**/*.mjs", "src/**/*.json", "src/*.css", "src/**/*.css",
            "icons/*.png", "icons/*.svg", "fonts/*.ttf", "fonts/*.woff", "fonts/*.woff2", "fonts/*.txt")
        exclude("**/.*", "**/.*/**", "**/*.map", "**/test/**", "**/tests/**")
    }
    into(stagedAssets)
    includeEmptyDirs = false
}
android {
    namespace = "org.nafiev.eattrio"
    compileSdk = 36
    buildToolsVersion = "36.0.0"
    defaultConfig {
        applicationId = "org.nafiev.eattrio"
        minSdk = 28
        targetSdk = 36
        versionCode = 6
        versionName = "0.2.5-pilot"
    }
    buildFeatures { buildConfig = true }
    sourceSets.getByName("main").assets.srcDir(stagedAssets)
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    buildTypes {
        debug { isMinifyEnabled = false }
        release { isMinifyEnabled = false }
    }
}
kotlin {
    compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) }
}
tasks.named("preBuild").configure { dependsOn(stageEatTrioAssets) }

dependencies {
    implementation("androidx.activity:activity:1.10.1")
    implementation("androidx.webkit:webkit:1.18.0")
    implementation("androidx.health.connect:connect-client:1.1.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
}
