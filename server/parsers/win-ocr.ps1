# ==============================================================================
# DIGITAL MEMORY SEARCH ENGINE — WINDOWS 11 NATIVE OCR BRIDGE
# Uses built-in Windows.Media.Ocr.OcrEngine for 100% offline, local OCR
# ==============================================================================
param (
    [Parameter(Mandatory=$true)]
    [string]$ImagePath
)

$ErrorActionPreference = "Stop"

try {
    if (-not (Test-Path $ImagePath)) {
        Write-Output '{"error": "File not found", "text": "", "status": "error"}'
        exit 0
    }

    $resolved = (Resolve-Path $ImagePath).Path

    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    $asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { 
        $_.Name -eq 'AsTask' -and $_.IsGenericMethodDefinition -and $_.GetParameters().Count -eq 1 
    })[0]

    function Await-Async($asyncOp, $resultType) {
        $asTask = $asTaskGeneric.MakeGenericMethod($resultType)
        $task = $asTask.Invoke($null, @($asyncOp))
        $task.Wait() | Out-Null
        return $task.Result
    }

    [Windows.Media.Ocr.OcrEngine, Windows.Media.Ocr, ContentType = WindowsRuntime] | Out-Null
    [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType = WindowsRuntime] | Out-Null
    [Windows.Graphics.Imaging.SoftwareBitmap, Windows.Graphics.Imaging, ContentType = WindowsRuntime] | Out-Null
    [Windows.Media.Ocr.OcrResult, Windows.Media.Ocr, ContentType = WindowsRuntime] | Out-Null

    $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
    if (-not $engine) {
        Write-Output '{"error": "No OCR language profile available", "text": "", "status": "error"}'
        exit 0
    }

    $fs = [System.IO.File]::OpenRead($resolved)
    $ras = [System.IO.WindowsRuntimeStreamExtensions]::AsRandomAccessStream($fs)
    $decoder = Await-Async ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($ras)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $bitmap = Await-Async ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $ocrResult = Await-Async ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
    $fs.Close()

    $lines = @()
    if ($ocrResult.Lines) {
        foreach ($line in $ocrResult.Lines) {
            $lines += $line.Text
        }
    }

    $outObj = @{
        text = $ocrResult.Text
        lines = $lines
        language = $engine.RecognizerLanguage.DisplayName
        status = "ok"
    }

    Write-Output ($outObj | ConvertTo-Json -Compress)
} catch {
    $errObj = @{
        error = $_.Exception.Message
        text = ""
        status = "error"
    }
    Write-Output ($errObj | ConvertTo-Json -Compress)
}
