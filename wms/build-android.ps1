$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
  throw "Node.js 22+ is required. Install Node.js, reopen PowerShell and retry."
}
if (-not (Get-Command python -ErrorAction SilentlyContinue)) {
  throw "Python 3 is required to configure Android permissions."
}
npm install
if ($LASTEXITCODE -ne 0) { throw "npm install failed." }

if (-not (Test-Path "android")) {
  npm run mobile:android:add
  if ($LASTEXITCODE -ne 0) { throw "Capacitor could not create the Android project." }
}

npm run build:mobile
if ($LASTEXITCODE -ne 0) { throw "Frontend build failed." }

npx cap sync android
if ($LASTEXITCODE -ne 0) { throw "Capacitor sync failed." }

python scripts/patch_android_manifest.py
if ($LASTEXITCODE -ne 0) { throw "Android manifest configuration failed." }

Push-Location android
try {
  if (Test-Path ".\gradlew.bat") {
    .\gradlew.bat assembleDebug
    if ($LASTEXITCODE -ne 0) { throw "Gradle Android build failed." }
  } else {
    throw "Gradle wrapper not found. Android Studio / Android SDK setup may be incomplete."
  }
} finally {
  Pop-Location
}

Write-Host ""
Write-Host "APK: android\app\build\outputs\apk\debug\app-debug.apk"
