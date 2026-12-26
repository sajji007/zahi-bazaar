import java.util.Properties

plugins { id("com.android.application") }

// The one Zahi Bazaar key (scripts/ci/app-key.sh). Never in the repository.
val keyProps = Properties().apply { val f = rootProject.file("key.properties"); if (f.exists()) f.inputStream().use { load(it) } }

fun com.android.build.api.dsl.ApplicationProductFlavor.what(name: String, who: String, home: String, orders: String, channel: String, waitTitle: String, waitText: String, back: String) {
    resValue("string", "app_name", name); resValue("string", "ring_channel", channel); resValue("string", "wait_title", waitTitle); resValue("string", "wait_text", waitText); resValue("color", "icon_back", back)
    buildConfigField("String", "WHO", "\"$who\""); buildConfigField("String", "HOME", "\"$home\""); buildConfigField("String", "ORDERS", "\"$orders\"")
    manifestPlaceholders["scheme"] = "zahi" + who.lowercase()
}

android {
    namespace = "pk.zahi.bazaar.admin"
    compileSdk = 36
    defaultConfig {
        minSdk = 26
        targetSdk = 34
        // the test build talks to a small pretend server on the machine that runs the emulator
        val site = (project.findProperty("site") as String?) ?: "https://zahi.pk"
        buildConfigField("String", "SITE", "\"$site\"")
        buildConfigField("boolean", "PLAY", "false")
        buildConfigField("int", "EVERY_SECONDS", (project.findProperty("every") as String?) ?: "60")
        manifestPlaceholders["cleartext"] = site.startsWith("http://").toString()
    }
    // three working apps from one source: the owner's, the shop's and the rider's. Numbers go up together with apps/api/src/lib/app-versions.ts
    flavorDimensions += "who"
    productFlavors {
        create("admin") {
            applicationId = "pk.zahi.bazaar.admin"; versionCode = 2
            versionName = "1.1.0"
            what("Zahi Bazaar Admin", "Admin", "/admin", "/admin/store?tab=orders", "Naye orders", "Naye order ka intezar", "Order aate hi phone bajega", "#14121F")
        }
        create("seller") {
            applicationId = "pk.zahi.bazaar.seller"; versionCode = 1
            versionName = "1.0.0"
            what("Zahi Bazaar Seller", "Seller", "/seller", "/seller?tab=orders", "Naye orders", "Naye order ka intezar", "Order aate hi phone bajega", "#2F5BFF")
        }
        create("rider") {
            applicationId = "pk.zahi.bazaar.rider"; versionCode = 1
            versionName = "1.0.0"
            what("Zahi Rider", "Rider", "/rider", "/rider", "Naya kaam", "Naye kaam ka intezar", "Delivery milte hi phone bajega", "#FFD12E")
        }
    }
    buildFeatures { buildConfig = true; resValues = true }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    signingConfigs {
        if (keyProps.getProperty("storeFile") != null) create("release") {
            storeFile = file(keyProps.getProperty("storeFile")); storePassword = keyProps.getProperty("storePassword")
            keyAlias = keyProps.getProperty("keyAlias"); keyPassword = keyProps.getProperty("keyPassword")
        }
    }
    // without the key there is no release app at all: one signed with another key could not be updated
    buildTypes {
        release { signingConfig = signingConfigs.findByName("release"); isMinifyEnabled = false }
        // The same app for the Play Store (shop and rider): made for Android 16, and without the always-running service and the battery question, which
        // Google allows only for other kinds of apps. It asks for news every minute while it is open and about every 15 minutes otherwise (WatchJob).
        create("play") { initWith(getByName("release")); matchingFallbacks += "release"; buildConfigField("boolean", "PLAY", "true") }
    }
}

// Play versions count from 10 on, so that a Play app is never told to fetch the APK of the same number
androidComponents {
    beforeVariants(selector().withBuildType("play")) { it.targetSdk = 36; it.enable = it.flavorName != "admin" }
    onVariants(selector().withBuildType("play")) { v -> v.outputs.forEach { it.versionCode.set(10); it.versionName.set("1.1.0") } }
}
