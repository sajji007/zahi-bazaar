import java.util.Properties

plugins { id("com.android.application") }

// The one Zahi Bazaar key (scripts/ci/app-key.sh). Never in the repository.
val keyProps = Properties().apply { val f = rootProject.file("key.properties"); if (f.exists()) f.inputStream().use { load(it) } }

android {
    namespace = "pk.zahi.bazaar.admin"
    compileSdk = 35
    defaultConfig {
        applicationId = "pk.zahi.bazaar.admin"
        minSdk = 26
        targetSdk = 34
        versionCode = 1
        versionName = "1.0.0"
        // the test build talks to a small pretend server on the machine that runs the emulator
        val site = (project.findProperty("site") as String?) ?: "https://bazaar.zahi.pk"
        buildConfigField("String", "SITE", "\"$site\"")
        buildConfigField("int", "EVERY_SECONDS", (project.findProperty("every") as String?) ?: "60")
        manifestPlaceholders["cleartext"] = site.startsWith("http://").toString()
    }
    buildFeatures { buildConfig = true }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    signingConfigs {
        if (keyProps.getProperty("storeFile") != null) create("release") {
            storeFile = file(keyProps.getProperty("storeFile")); storePassword = keyProps.getProperty("storePassword")
            keyAlias = keyProps.getProperty("keyAlias"); keyPassword = keyProps.getProperty("keyPassword")
        }
    }
    // without the key there is no release app at all: one signed with another key could not be updated
    buildTypes { release { signingConfig = signingConfigs.findByName("release"); isMinifyEnabled = false } }
}
