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
    // No app dependencies: the whole game (Rust -> WebAssembly) is embedded as
    // offline assets under app/src/main/assets/www and opened by the tiny
    // WebView shell in MainActivity. No network access is ever required.
}
