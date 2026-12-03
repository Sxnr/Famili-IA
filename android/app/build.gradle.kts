plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val servidor = (project.findProperty("pasoapaso.servidor") as String?)?.trimEnd('/') ?: "https://hackaton-8mswx0ih9-acme-9e3d1.vercel.app"

// frases.json (raíz del repo) es la única fuente de las frases fijas: se copia a los assets al compilar
val copiarFrases by tasks.registering(Copy::class) {
    from(rootProject.file("../frases.json"))
    into(layout.buildDirectory.dir("generated/frases"))
}

android {
    namespace = "cl.pasoapaso.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "cl.pasoapaso.app"
        minSdk = 30
        targetSdk = 35
        versionCode = (System.getenv("GITHUB_RUN_NUMBER") ?: "1").toInt()
        versionName = "1.0.${System.getenv("GITHUB_RUN_NUMBER") ?: "0"}"
        buildConfigField("String", "URL_SERVIDOR", "\"$servidor\"")
    }

    signingConfigs {
        // Llave de DEMO, no secreta (ver android/keystore/LEEME.md): permite instalar cada versión encima de la anterior
        getByName("debug") {
            storeFile = rootProject.file("keystore/debug.keystore")
            storePassword = "android"
            keyAlias = "androiddebugkey"
            keyPassword = "android"
        }
    }

    buildTypes {
        getByName("debug") {
            signingConfig = signingConfigs.getByName("debug")
        }
        getByName("release") {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("debug")
        }
    }

    buildFeatures {
        buildConfig = true
    }

    sourceSets {
        getByName("main").assets.srcDir(layout.buildDirectory.dir("generated/frases"))
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    testOptions {
        unitTests.isReturnDefaultValues = true
    }

    lint {
        abortOnError = false
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
    }
}

tasks.named("preBuild") { dependsOn(copiarFrases) }

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    testImplementation("junit:junit:4.13.2")
}
