import java.nio.file.Files

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}
val sourceAssets = providers.gradleProperty("eattrioAssetsDir")
val updateClientId = providers.gradleProperty("eattrioUpdateClientId").orElse("").get()
val updateRepo = providers.gradleProperty("eattrioUpdateRepo").orElse("").get()
val updateOwnerId = providers.gradleProperty("eattrioUpdateOwnerId").orElse("0").get()
require(
    (updateClientId.isEmpty() && updateRepo.isEmpty() && updateOwnerId == "0") ||
    (updateClientId.matches(Regex("[A-Za-z0-9_.-]{8,100}")) &&
     updateRepo.matches(Regex("[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?/[A-Za-z0-9][A-Za-z0-9._-]{0,99}")) &&
     !updateRepo.contains("..") && updateOwnerId.matches(Regex("[0-9]{1,18}")) && updateOwnerId.toLong() > 0)
) { "Updater config must be absent or exact public client id/private repo/owner ID" }

val stagedAssets = layout.buildDirectory.dir("generated/eattrioAssets")
val stageEatTrioAssets by tasks.registering(Sync::class) {
    val rawPath = sourceAssets.orNull ?: throw GradleException("Supply -PeattrioAssetsDir=<absolute path to native web shell>")
    val src = file(rawPath)
    doFirst {
        require(src.isDirectory && listOf("index.html","src/app.js","native-panel.mjs","native-panel.css","native-backup.mjs","native-voice.mjs","native-ai.mjs","src/native-calories.mjs","energy-policy.mjs").all { src.resolve(it).isFile }) { "Missing native web shell" }
        require(src.walkTopDown().none { Files.isSymbolicLink(it.toPath()) }) { "Symbolic links are not supported in native assets" }
    }
    from(src) {
        include("index.html", "style.css", "manifest.webmanifest", "native-panel.mjs", "native-panel.css", "native-backup.mjs", "native-voice.mjs", "native-ai.mjs", "energy-policy.mjs", "src/*.js", "src/**/*.js", "src/*.mjs", "src/**/*.mjs", "src/**/*.json", "src/*.css", "src/**/*.css",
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
        versionCode = 5
        versionName = "0.2.4-pilot"
        buildConfigField("String", "UPDATE_CLIENT_ID", "\"$updateClientId\"")
        buildConfigField("String", "UPDATE_REPO", "\"$updateRepo\"")
        buildConfigField("long", "UPDATE_OWNER_ID", "${updateOwnerId}L")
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
