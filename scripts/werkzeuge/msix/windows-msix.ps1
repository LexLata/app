# Verpackt die vorhandene NSIS-Bauquelle. Signiert nur die getrennte Testkopie.
param([switch]$Testsignatur)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

function SdkWerkzeug([string]$Name) {
    # GitHubs Windows-Runner liefert das Windows SDK mit. Kein nachgeladener Packer.
    $sdk = Join-Path ${env:ProgramFiles(x86)} 'Windows Kits\10\bin\10.0.26100.0\x64'
    $pfad = Join-Path $sdk "$Name.exe"
    $signatur = Get-AuthenticodeSignature -LiteralPath $pfad
    if ($signatur.Status -ne 'Valid' -or
        $signatur.SignerCertificate.Subject -notmatch '(^|, )CN=Microsoft (Corporation|Windows|Windows Kits Publisher)(,|$)') {
        throw "SDK 10.0.26100.0: Keine gültige Microsoft-Signatur für $pfad."
    }
    return $pfad
}

function TestkopieSignieren([string]$Paket, [string]$Publisher, [string]$Version, [string]$SignTool) {
    $ziel = New-Item -ItemType Directory -Path 'src-tauri/target/release/msix-test'
    $testpaket = Join-Path $ziel.FullName 'LexLata-test.msix'
    $cer = Join-Path $ziel.FullName 'LexLata-test.cer'
    Copy-Item -LiteralPath $Paket -Destination $testpaket

    $zertifikat = New-SelfSignedCertificate -Type CodeSigningCert -Subject $Publisher `
        -CertStoreLocation 'Cert:\CurrentUser\My' -KeyExportPolicy NonExportable `
        -HashAlgorithm SHA256 -NotAfter (Get-Date).AddDays(7)
    $fingerabdruck = $zertifikat.Thumbprint
    $vertrauenspfad = "Cert:\LocalMachine\TrustedPeople\$fingerabdruck"
    try {
        if ($zertifikat.Subject -cne $Publisher) {
            throw 'Testzertifikat und Publisher des Manifests stimmen nicht überein.'
        }
        & $SignTool sign /s My /sha1 $fingerabdruck /fd SHA256 $testpaket
        if ($LASTEXITCODE -ne 0) { throw 'SignTool konnte das Test-MSIX nicht signieren.' }

        Export-Certificate -Cert $zertifikat -FilePath $cer -Type CERT | Out-Null
        $cerSha256 = (Get-FileHash -LiteralPath $cer -Algorithm SHA256).Hash
        if ($cerSha256 -ne $zertifikat.GetCertHashString([System.Security.Cryptography.HashAlgorithmName]::SHA256)) {
            throw 'Die exportierte CER-Datei stimmt nicht mit dem Testzertifikat überein.'
        }

        # Nur zur Prüfung auf diesem Wegwerf-Runner. In finally wieder entfernen.
        Import-Certificate -FilePath $cer -CertStoreLocation 'Cert:\LocalMachine\TrustedPeople' | Out-Null
        & $SignTool verify /pa /v $testpaket
        if ($LASTEXITCODE -ne 0) { throw 'SignTool konnte die Codesignatur des Test-MSIX nicht bestätigen.' }
        $signatur = Get-AuthenticodeSignature -LiteralPath $testpaket
        if ($signatur.Status -ne 'Valid' -or $signatur.SignerCertificate.Subject -cne $Publisher -or
            $signatur.SignerCertificate.Thumbprint -ne $fingerabdruck) {
            throw 'Die geprüfte Codesignatur verwendet eine andere Signierungsidentität.'
        }
        $commit = git rev-parse HEAD
        if ($LASTEXITCODE -ne 0) { throw 'Gebauter Commit nicht feststellbar.' }
        $testSha256 = (Get-FileHash -LiteralPath $testpaket -Algorithm SHA256).Hash
        @"
LexLata – Windows-Testbau
Commit: $commit
MSIX-Version: $Version
Workflow-Lauf: $env:GITHUB_SERVER_URL/$env:GITHUB_REPOSITORY/actions/runs/$env:GITHUB_RUN_ID

Fingerabdruck des Testzertifikats (Windows/SHA-1): $fingerabdruck
SHA-256 LexLata-test.cer: $cerSha256
SHA-256 LexLata-test.msix: $testSha256
Gültig bis: $($zertifikat.NotAfter.ToString('yyyy-MM-dd HH:mm zzz'))

1. Artefakt aus dem eigenen geprüften Workflow-Lauf für den erwarteten Commit
   herunterladen und entpacken. Beide Dateihashes in PowerShell mit
   Get-FileHash -Algorithm SHA256 prüfen. Die CER-Datei öffnen und in den
   Zertifikatsdetails den Fingerabdruck abgleichen.
2. Mit Zustimmung einer berechtigten administrativen Person das öffentliche
   Zertifikat für den lokalen Computer nur unter Vertrauenswürdige Personen
   (LocalMachine\TrustedPeople) importieren. Vertrauenswürdige Stammzertifizierungs-
   stellen dafür nicht verwenden.
3. LexLata-test.msix per Doppelklick installieren und ausschließlich mit
   Testdaten arbeiten. Das Testpaket hat dieselbe Paketidentität und denselben
   Store-Hinweis wie das Store-Paket. Die Testinstallation erhält keine
   Store-Updates. Bei einem neuen Testbau kann ein anderes Zertifikat nötig sein.
4. App nach dem Test deinstallieren. In certlm.msc unter Vertrauenswürdige
   Personen genau das Testzertifikat anhand des Fingerabdrucks entfernen.

Fehlende Berechtigung und Blockierungen durch Smart App Control dokumentieren.
Schutzfunktionen aktiviert lassen. Eine Installation mit -AllowUnsigned
ist kein gleichwertiger Test.
"@ | Set-Content -LiteralPath (Join-Path $ziel.FullName 'Pruefanleitung.txt') -Encoding utf8
    } finally {
        try {
            if (Test-Path -LiteralPath $vertrauenspfad) {
                Remove-Item -LiteralPath $vertrauenspfad
            }
        } finally {
            Remove-Item -LiteralPath "Cert:\CurrentUser\My\$fingerabdruck" -DeleteKey
        }
    }
}

$makeAppx = SdkWerkzeug 'MakeAppx'
$skript = Join-Path $PSScriptRoot 'msix.mjs'
$paket = node $skript bauen $makeAppx
if ($LASTEXITCODE -ne 0) { throw 'MSIX-Paketierung fehlgeschlagen.' }

if ($Testsignatur) {
    $version = (Get-Content 'package.json' -Raw | ConvertFrom-Json).version
    $pruefergebnis = node $skript pruefen $paket $version
    if ($LASTEXITCODE -ne 0) { throw 'Das unsignierte MSIX ist zur Testsignierung ungeeignet.' }
    $geprueft = $pruefergebnis | ConvertFrom-Json
    TestkopieSignieren $paket $geprueft.publisher $geprueft.version (SdkWerkzeug 'SignTool')
}
