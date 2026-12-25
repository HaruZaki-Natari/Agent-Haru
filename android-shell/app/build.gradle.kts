plugins {
    id("com.android.application")
}

android {
    namespace = "com.haruzaki.haruio"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.haruzaki.haruio"
        minSdk = 26
        targetSdk = 35
        // CI (release-io-apk.yml) rewrites these two lines from the release version.
        versionCode = 100
        versionName = "0.1"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
        debug {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    // The whole game (Rust -> WebAssembly) is embedded as offline assets under
    // app/src/main/assets/www. WebViewAssetLoader serves those assets to the
    // WebView over a fake https origin on-device, so ES-module/WASM loading
    // works — still fully offline, no network is ever used.
    implementation("androidx.webkit:webkit:1.11.0")
}
