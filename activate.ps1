<#
.SYNOPSIS
  Activates the NutriAdapt Python virtual environment (.venv) and automatically
  downloads/installs all dependencies from requirements.txt when needed.
#>

$ProjectRoot = $PSScriptRoot
$VenvDir = Join-Path $ProjectRoot ".venv"
$ActivateScript = Join-Path $VenvDir "Scripts\Activate.ps1"
$ReqFile = Join-Path $ProjectRoot "requirements.txt"
$HashMarker = Join-Path $VenvDir ".requirements.sha256"

if (-not (Test-Path $ActivateScript)) {
    Write-Host "[NutriAdapt] Creating virtual environment in .venv..." -ForegroundColor Cyan
    python -m venv $VenvDir
    if ($LASTEXITCODE -ne 0) {
        Write-Error "Failed to create virtual environment. Ensure Python 3 is installed."
        return
    }
}

# Activate virtual environment in the current PowerShell session
. $ActivateScript

if (Test-Path $ReqFile) {
    $CurrentHash = (Get-FileHash -Path $ReqFile -Algorithm SHA256).Hash
    $InstalledHash = if (Test-Path $HashMarker) { (Get-Content -Path $HashMarker -Raw).Trim() } else { "" }

    if ($CurrentHash -ne $InstalledHash) {
        Write-Host "[NutriAdapt] Syncing dependencies from requirements.txt..." -ForegroundColor Yellow
        & (Join-Path $VenvDir "Scripts\python.exe") -m pip install -r $ReqFile
        if ($LASTEXITCODE -eq 0) {
            Set-Content -Path $HashMarker -Value $CurrentHash -NoNewline
            Write-Host "[NutriAdapt] All dependencies installed into .venv." -ForegroundColor Green
        } else {
            Write-Warning "Dependency installation reported an error. Check your network connection."
        }
    } else {
        Write-Host "[NutriAdapt] .venv active & all requirements.txt dependencies up to date." -ForegroundColor Green
    }
}
