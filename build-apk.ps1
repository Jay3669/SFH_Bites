$ErrorActionPreference = 'Stop'

$projectRoot = $PSScriptRoot
$gradleFile = Join-Path $projectRoot 'android\app\build.gradle'
$versionFile = Join-Path $projectRoot '.apk-version'
$apkPath = Join-Path $projectRoot 'android\app\build\outputs\apk\debug\app-debug.apk'
$releaseDirectory = Join-Path $projectRoot 'releases'

if (-not (Test-Path $gradleFile)) {
    throw "Android project not found: $gradleFile"
}

$gradleOriginal = [System.IO.File]::ReadAllText($gradleFile)
$versionCodeMatches = [regex]::Matches($gradleOriginal, '(?m)^(\s*versionCode\s+)\d+')
$versionNameMatches = [regex]::Matches($gradleOriginal, '(?m)^(\s*versionName\s+)"[^"]+"')
if ($versionCodeMatches.Count -ne 1 -or $versionNameMatches.Count -ne 1) {
    throw "Could not uniquely find versionCode and versionName in $gradleFile"
}

$version = '0.0'
if (Test-Path $versionFile) {
    $previousVersion = [System.IO.File]::ReadAllText($versionFile).Trim()
    if ($previousVersion -notmatch '^(\d+)\.(\d+)$') {
        throw "Invalid version in $versionFile : '$previousVersion'"
    }

    $major = [int]$Matches[1]
    $minor = [int]$Matches[2] + 1
    if ($minor -gt 9) {
        $major++
        $minor = 0
    }
    $version = "$major.$minor"
}

$currentVersionCode = [int]([regex]::Match($versionCodeMatches[0].Value, '\d+$').Value)
$nextVersionCode = [int]$currentVersionCode + 1
$gradleUpdated = [regex]::Replace(
    $gradleOriginal,
    '(?m)^(\s*versionCode\s+)\d+',
    ('${1}' + $nextVersionCode),
    1
)
$gradleUpdated = [regex]::Replace(
    $gradleUpdated,
    '(?m)^(\s*versionName\s+)"[^"]+"',
    ('${1}"' + $version + '"'),
    1
)
[System.IO.File]::WriteAllText($gradleFile, $gradleUpdated)

try {
    Push-Location $projectRoot
    try {
        & npm run build
        if ($LASTEXITCODE -ne 0) {
            throw "Web build failed with exit code $LASTEXITCODE"
        }

        & npx cap sync android
        if ($LASTEXITCODE -ne 0) {
            throw "Capacitor sync failed with exit code $LASTEXITCODE"
        }

        Push-Location (Join-Path $projectRoot 'android')
        try {
            & .\gradlew.bat assembleDebug
            if ($LASTEXITCODE -ne 0) {
                throw "Android build failed with exit code $LASTEXITCODE"
            }
        }
        finally {
            Pop-Location
        }
    }
    finally {
        Pop-Location
    }

    if (-not (Test-Path $apkPath)) {
        throw "Android build succeeded but APK was not found: $apkPath"
    }

    New-Item -ItemType Directory -Force -Path $releaseDirectory | Out-Null
    $versionedApk = Join-Path $releaseDirectory "SFH_Bites-$version.apk"
    $latestApk = Join-Path $releaseDirectory 'SFH_Bites-latest.apk'
    Copy-Item -Force $apkPath $versionedApk
    Copy-Item -Force $apkPath $latestApk
    [System.IO.File]::WriteAllText($versionFile, $version)

    Write-Host "Created APK: $versionedApk"
    Write-Host "Latest APK:  $latestApk"
    Start-Process explorer.exe -ArgumentList $releaseDirectory
}
catch {
    [System.IO.File]::WriteAllText($gradleFile, $gradleOriginal)
    throw
}
