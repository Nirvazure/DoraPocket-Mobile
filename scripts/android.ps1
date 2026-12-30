$ErrorActionPreference='Stop'
$env:NODE_ENV='production'
$env:EXPO_NO_TELEMETRY='1'
if(!$env:ANDROID_HOME){throw 'Set ANDROID_HOME to your Android SDK path'}
$root=Split-Path $PSScriptRoot -Parent
Set-Location $root
npm.cmd run check
if($LASTEXITCODE){exit $LASTEXITCODE}
if(!(Test-Path android/gradlew.bat)){
  npx.cmd expo prebuild --platform android --no-install
  if($LASTEXITCODE){exit $LASTEXITCODE}
}
$extra=@()
if ($env:DORA_GRADLE_INIT) { $extra+=@('-I',$env:DORA_GRADLE_INIT) }
Push-Location android
try{
  .\gradlew.bat :app:assembleRelease -PreactNativeArchitectures=arm64-v8a --max-workers=4 --console=plain @extra
  if($LASTEXITCODE){exit $LASTEXITCODE}
} finally { Pop-Location }
$apk='android/app/build/outputs/apk/release/app-release.apk'
$signer=Get-ChildItem "$env:ANDROID_HOME/build-tools/*/apksigner.bat" | Sort-Object FullName -Descending | Select-Object -First 1
& $signer.FullName verify --verbose $apk
if($LASTEXITCODE){exit $LASTEXITCODE}
$permissions=& (Join-Path $signer.DirectoryName 'aapt.exe') dump permissions $apk
if(!($permissions -match 'android.permission.RECORD_AUDIO')){throw 'Missing microphone permission'}
node scripts/verify-apk.cjs $apk
if($LASTEXITCODE){exit $LASTEXITCODE}
Copy-Item $apk DoraPocket-Phase4.apk
Get-FileHash DoraPocket-Phase4.apk | Format-List
