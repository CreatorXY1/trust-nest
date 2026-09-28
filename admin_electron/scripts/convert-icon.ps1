Add-Type -AssemblyName System.Drawing
$pngPath = Resolve-Path "admin_electron/assets/icon.png"
$icoPath = Join-Path (Split-Path $pngPath) "icon.ico"

$bmp = [System.Drawing.Bitmap]::FromFile($pngPath)
$resized = New-Object System.Drawing.Bitmap(256, 256)
$g = [System.Drawing.Graphics]::FromImage($resized)
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
$g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
$g.DrawImage($bmp, 0, 0, 256, 256)

$ms = New-Object System.IO.MemoryStream
$resized.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
$pngBytes = $ms.ToArray()

$fs = [System.IO.File]::OpenWrite($icoPath)
$bw = New-Object System.IO.BinaryWriter($fs)

# ICONDIR
$bw.Write([uint16]0) # Reserved
$bw.Write([uint16]1) # Type 1 = Icon
$bw.Write([uint16]1) # Image count = 1

# ICONDIRENTRY
$bw.Write([byte]0)   # Width 0 = 256
$bw.Write([byte]0)   # Height 0 = 256
$bw.Write([byte]0)   # Colors
$bw.Write([byte]0)   # Reserved
$bw.Write([uint16]1) # Color planes
$bw.Write([uint16]32)# Bits per pixel
$bw.Write([uint32]$pngBytes.Length) # Image size
$bw.Write([uint32]22) # Offset (6 + 16 = 22)

# Image Data (PNG compressed)
$bw.Write($pngBytes)

$bw.Close()
$fs.Close()
$g.Dispose()
$resized.Dispose()
$bmp.Dispose()
$ms.Dispose()

Write-Host "Created $icoPath size: $((Get-Item $icoPath).Length) bytes"
