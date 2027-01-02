plugins { id("com.android.application") version "8.13.2" }

val site = "180.ylarena.online"

android {
  namespace = "online.ylarena.hisher180"
  compileSdk = 36
  defaultConfig {
    applicationId = "online.ylarena.hisher180" // public/.well-known/assetlinks.json names it too
    minSdk = 24 // Android 7
    targetSdk = 36
    versionCode = 3 // one more for every version that is handed out
    versionName = "1.2"
    resValue("string", "site", "https://$site")
    manifestPlaceholders["site"] = site
  }
  // build.mjs beside this says where the key is. Without it the app isn't signed, and no device installs it.
  val key = System.getenv("APP_KEY")
  if (key != null) signingConfigs.create("own") {
    storeFile = file(key)
    storePassword = System.getenv("APP_KEY_PASSWORD")
    keyAlias = "app"
    keyPassword = System.getenv("APP_KEY_PASSWORD")
    // All the ways there are: some installers on phones are older than the Android they run on.
    enableV1Signing = true
    enableV2Signing = true
    enableV3Signing = true
  }
  buildTypes {
    release {
      isMinifyEnabled = true
      isShrinkResources = true
      proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
      signingConfig = signingConfigs.findByName("own")
    }
  }
  compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
  dependenciesInfo { includeInApk = false; includeInBundle = false }
}

dependencies { implementation("com.google.androidbrowserhelper:androidbrowserhelper:2.8.0") }
