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
    compileSdk = 35
    defaultConfig {
        minSdk = 26
        targetSdk = 34
        // the test build talks to a small pretend server on the machine that runs the emulator
        val site = (project.findProperty("site") as String?) ?: "https://bazaar.zahi.pk"
        buildConfigField("String", "SITE", "\"$site\"")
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
    buildTypes { release { signingConfig = signingConfigs.findByName("release"); isMinifyEnabled = false } }
}
