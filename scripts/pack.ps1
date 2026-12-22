$ErrorActionPreference = 'Stop'
$project = Split-Path -Path $PSScriptRoot -Parent
$manifest = Get-Content -LiteralPath (Join-Path $project 'manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
if ($manifest.id -ne 'niflheim-companion' -or $manifest.version -notmatch '^\d+\.\d+\.\d+$') {
    throw 'Invalid Niflheim manifest.'
}
& node (Join-Path $project 'build.cjs')
if ($LASTEXITCODE -ne 0) { throw 'Build failed.' }
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$dist = Join-Path $project 'dist'
$plugin = Join-Path $dist $manifest.id
$archivePath = Join-Path $dist ('Niflheim-' + $manifest.version + '.zip')
$names = @('manifest.json','main.js','styles.css')
# Package only the public plugin interface. No directory recursion or settings.
$stream = [System.IO.MemoryStream]::new()
try {
    $archive = [System.IO.Compression.ZipArchive]::new($stream,[System.IO.Compression.ZipArchiveMode]::Create,$true)
    try {
        foreach ($name in $names) {
            $entry = $archive.CreateEntry($manifest.id + '/' + $name)
            $entry.LastWriteTime = [DateTimeOffset]::new(2000,1,1,0,0,0,[TimeSpan]::Zero)
            $bytes = [System.IO.File]::ReadAllBytes((Join-Path $plugin $name))
            $target = $entry.Open()
            try { $target.Write($bytes, 0, $bytes.Length) }
            finally { $target.Dispose() }
        }
    } finally { $archive.Dispose() }
    [System.IO.File]::WriteAllBytes($archivePath, $stream.ToArray())
} finally { $stream.Dispose() }
Get-FileHash -LiteralPath $archivePath -Algorithm SHA256
