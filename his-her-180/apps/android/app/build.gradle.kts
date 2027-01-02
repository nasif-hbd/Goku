plugins { id("com.android.application") version "8.13.2" }

val site = "180.ylarena.online"

android {
  namespace = "online.ylarena.holyglowup"
  compileSdk = 36
  defaultConfig {
    applicationId = "online.ylarena.holyglowup"
    minSdk = 30 // Android 11
    targetSdk = 34 // Android 14
    versionCode = 2 // one more for every version that is handed out
    versionName = "2.1"
    buildConfigField("String", "SITE", "\"https://$site\"")
  }
  buildFeatures { buildConfig = true }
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
    release { signingConfig = signingConfigs.findByName("own") }
    // The same app for trying it out on an emulated device, with a copy of the site: see src/trial.
    create("trial") {
      initWith(getByName("release"))
      isDebuggable = true
      matchingFallbacks += "release"
    }
  }
  compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
  dependenciesInfo { includeInApk = false; includeInBundle = false }
  lint { disable += "OldTargetApi" }
}
