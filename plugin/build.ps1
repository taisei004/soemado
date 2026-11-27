$ErrorActionPreference = 'Stop'
# Some launchers provide both Path and PATH. MSBuild rejects duplicate keys.
# Normalize only this process's environment; the Windows PATH is not changed.
$pt03Path = $env:PATH
Remove-Item Env:Path -ErrorAction SilentlyContinue
Remove-Item Env:PATH -ErrorAction SilentlyContinue
$env:Path = $pt03Path
$pt03VsWhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
if (-not (Test-Path -LiteralPath $pt03VsWhere)) {
    throw 'Visual Studio 2022 Build Tools is missing. Install Desktop development with C++ and CMake tools first.'
}
$pt03Vs = & $pt03VsWhere -latest -version '[17.0,18.0)' -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
if (-not $pt03Vs) { throw 'Visual Studio 2022 C++ tools are missing.' }
$pt03Cmake = Join-Path $pt03Vs 'Common7\IDE\CommonExtensions\Microsoft\CMake\CMake\bin\cmake.exe'
if (-not (Test-Path -LiteralPath $pt03Cmake)) { throw 'Visual Studio CMake tools are missing.' }
Push-Location $PSScriptRoot
try {
    & $pt03Cmake --preset windows-x64
    if ($LASTEXITCODE -ne 0) { throw 'Configure failed. Review the diagnostics above.' }
    & $pt03Cmake --build --preset windows-x64
    if ($LASTEXITCODE -ne 0) { throw 'Build failed. Review the diagnostics above.' }
    & $pt03Cmake --install build_x64 --config RelWithDebInfo --prefix "$PSScriptRoot\dist"
    if ($LASTEXITCODE -ne 0) { throw 'Packaging failed.' }
} finally { Pop-Location }
