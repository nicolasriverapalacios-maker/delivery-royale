# Captura la ventana de Chrome (con pestañas y barra de direcciones) a un PNG.
# Uso: powershell -File capturar-ventana.ps1 -Titulo "Delivery Royale" -Salida ruta.png
param([Parameter(Mandatory)][string]$Titulo, [Parameter(Mandatory)][string]$Salida)
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public class Ventana {
  public delegate bool EnumProc(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr p);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int attr, out RECT r, int size);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
}
"@
[Ventana]::SetProcessDPIAware() | Out-Null
$encontrada = [IntPtr]::Zero
$cb = [Ventana+EnumProc]{
  param($h, $p)
  if (-not [Ventana]::IsWindowVisible($h)) { return $true }
  $t = New-Object System.Text.StringBuilder 512; $c = New-Object System.Text.StringBuilder 256
  [Ventana]::GetWindowText($h, $t, 512) | Out-Null; [Ventana]::GetClassName($h, $c, 256) | Out-Null
  if ($c.ToString() -eq 'Chrome_WidgetWin_1' -and $t.ToString() -like "*$Titulo*Google Chrome*") { $script:encontrada = $h; return $false }
  return $true
}
[Ventana]::EnumWindows($cb, [IntPtr]::Zero) | Out-Null
if ($encontrada -eq [IntPtr]::Zero) { Write-Error "No se encontró una ventana de Chrome con '$Titulo'"; exit 2 }
[Ventana]::ShowWindow($encontrada, 9) | Out-Null
# HWND_TOPMOST = -1; SWP_NOMOVE|SWP_NOSIZE|SWP_SHOWWINDOW = 0x43
[Ventana]::SetWindowPos($encontrada, [IntPtr](-1), 0, 0, 0, 0, 0x43) | Out-Null
Start-Sleep -Milliseconds 350
$r = New-Object Ventana+RECT
[Ventana]::DwmGetWindowAttribute($encontrada, 9, [ref]$r, [System.Runtime.InteropServices.Marshal]::SizeOf($r)) | Out-Null
$w = $r.Right - $r.Left; $h = $r.Bottom - $r.Top
$bmp = New-Object System.Drawing.Bitmap $w, $h
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($r.Left, $r.Top, 0, 0, (New-Object System.Drawing.Size $w, $h))
$g.Dispose()
if (Test-Path $Salida) { Remove-Item $Salida -Force }
$bmp.Save($Salida, [System.Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose()
[Ventana]::SetWindowPos($encontrada, [IntPtr](-2), 0, 0, 0, 0, 0x43) | Out-Null   # HWND_NOTOPMOST
Write-Output "$w x $h"
