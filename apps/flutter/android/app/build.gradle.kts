import java.util.Properties

plugins {
    id("com.android.application")
    id("dev.flutter.flutter-gradle-plugin")
}

val playStoreRelease = System.getenv("RETIVOX_PLAY_RELEASE") == "true"
val uploadKeyPropertiesFile = rootProject.file("key.properties")
val uploadKeyProperties = Properties().apply {
    if (uploadKeyPropertiesFile.isFile) uploadKeyPropertiesFile.inputStream().use(::load)
}
val uploadKeyFields = listOf("storeFile", "storePassword", "keyAlias", "keyPassword")
val hasUploadKey = uploadKeyFields.all { !uploadKeyProperties.getProperty(it).isNullOrBlank() }
if (playStoreRelease && !hasUploadKey) {
    throw GradleException("Google Play build requires the existing upload signing configuration in android/key.properties. No debug-signed AAB will be produced.")
}

android {
    namespace = "com.retivox.retivox_client"
    compileSdk = if (playStoreRelease) maxOf(flutter.compileSdkVersion, 36) else flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    defaultConfig {
        applicationId = "com.retivox.retivox_client"
        minSdk = flutter.minSdkVersion
        targetSdk = if (playStoreRelease) 36 else flutter.targetSdkVersion
        versionCode = flutter.versionCode
        versionName = flutter.versionName
    }

    if (playStoreRelease) {
        signingConfigs.create("retivoxUpload") {
            storeFile = rootProject.file(uploadKeyProperties.getProperty("storeFile"))
            storePassword = uploadKeyProperties.getProperty("storePassword")
            keyAlias = uploadKeyProperties.getProperty("keyAlias")
            keyPassword = uploadKeyProperties.getProperty("keyPassword")
        }
    }

    buildTypes {
        release {
            // Standard local release APKs retain the established debug signing behavior.
            // A Play distribution build must have a configured protected upload key.
            signingConfig = if (playStoreRelease) signingConfigs.getByName("retivoxUpload") else signingConfigs.getByName("debug")
        }
    }
}

kotlin {
    compilerOptions {
        jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
    }
}

flutter {
    source = "../.."
}
