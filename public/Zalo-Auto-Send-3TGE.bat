@echo off
chcp 65001 >nul
title Tro Ly Zalo PC - 3TGE
powershell -STA -NoProfile -ExecutionPolicy Bypass -Command "$s = (Get-Content -Raw -LiteralPath '%~f0' -Encoding UTF8) -replace '(?s)^.*?\r?\n#__PS_START__\r?\n',''; Invoke-Expression $s"
pause
goto :eof
#__PS_START__
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms

Add-Type @"
using System;
using System.Runtime.InteropServices;
public class ZaloWin32Helper {
    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool SetForegroundWindow(IntPtr hWnd);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

    [DllImport("user32.dll")]
    public static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
}
"@

function Send-JsonResponse {
    param(
        [System.Net.HttpListenerResponse]$Response,
        [int]$StatusCode,
        [hashtable]$Body
    )
    $Response.StatusCode = $StatusCode
    $Response.Headers['Access-Control-Allow-Origin'] = '*'
    $Response.Headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS'
    $Response.Headers['Access-Control-Allow-Headers'] = 'Content-Type'
    $Response.Headers['Access-Control-Allow-Private-Network'] = 'true'
    $Response.ContentType = 'application/json; charset=utf-8'
    $json = $Body | ConvertTo-Json -Compress
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
    $Response.ContentLength64 = $bytes.Length
    $Response.OutputStream.Write($bytes, 0, $bytes.Length)
    $Response.OutputStream.Close()
}

function Focus-RunningZaloWindow {
    $procs = @(Get-Process -Name 'Zalo' -ErrorAction SilentlyContinue)
    foreach ($p in $procs) {
        if ($p.MainWindowHandle -ne [IntPtr]::Zero) {
            [ZaloWin32Helper]::ShowWindow($p.MainWindowHandle, 9) | Out-Null
            [ZaloWin32Helper]::SetForegroundWindow($p.MainWindowHandle) | Out-Null
            return $true
        }
    }
    return $false
}

function Test-IsZaloForeground {
    $fg = [ZaloWin32Helper]::GetForegroundWindow()
    if ($fg -eq [IntPtr]::Zero) { return $false }
    [uint32]$fgPid = 0
    [ZaloWin32Helper]::GetWindowThreadProcessId($fg, [ref]$fgPid) | Out-Null
    $procs = @(Get-Process -Name 'Zalo' -ErrorAction SilentlyContinue)
    foreach ($p in $procs) {
        if ([uint32]$p.Id -eq $fgPid) { return $true }
    }
    return $false
}

$prefix = 'http://127.0.0.1:38472/'
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add($prefix)

try {
    $listener.Start()
} catch {
    Write-Host "[LOI] Khong the khoi dong cong noi bo 38472: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}

Write-Host '========================================================================' -ForegroundColor Cyan
Write-Host '  TRO LY ZALO PC - CONG TY 3TGE (DANG CHAY TREN 127.0.0.1:38472)' -ForegroundColor Yellow
Write-Host '========================================================================' -ForegroundColor Cyan
Write-Host '  Khi bam [Gui tin nhan cho khach hang] tren phan mem:' -ForegroundColor White
Write-Host '    1. Kiem tra Zalo PC dang mo (neu chua mo se bao loi)' -ForegroundColor Gray
Write-Host '    2. Hien Zalo PC va tim dung so dien thoai khach hang' -ForegroundColor Gray
Write-Host '    3. Copy va dan tin nhan (Ctrl+V) vao o chat - KHONG tu bam Gui' -ForegroundColor Gray
Write-Host '========================================================================' -ForegroundColor Cyan

try {
    while ($listener.IsListening) {
        $ctx = $listener.GetContext()
        $req = $ctx.Request
        $res = $ctx.Response

        try {
            if ($req.HttpMethod -eq 'OPTIONS') {
                $res.StatusCode = 204
                $res.Headers['Access-Control-Allow-Origin'] = '*'
                $res.Headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS'
                $res.Headers['Access-Control-Allow-Headers'] = 'Content-Type'
                $res.Headers['Access-Control-Allow-Private-Network'] = 'true'
                $res.OutputStream.Close()
                continue
            }

            if ($req.HttpMethod -ne 'POST' -or $req.Url.AbsolutePath -ne '/zalo-prepare') {
                Send-JsonResponse -Response $res -StatusCode 404 -Body @{ ok = $false; code = 'NOT_FOUND' }
                continue
            }

            $reader = New-Object System.IO.StreamReader($req.InputStream, [System.Text.Encoding]::UTF8)
            $rawBody = $reader.ReadToEnd()
            $reader.Close()

            $payload = $rawBody | ConvertFrom-Json
            $cleanPhone = ([string]$payload.phone) -replace '[^0-9]', ''
            $message = [string]$payload.message

            if ($cleanPhone -notmatch '^\d{8,15}$' -or [string]::IsNullOrWhiteSpace($message)) {
                Send-JsonResponse -Response $res -StatusCode 400 -Body @{ ok = $false; code = 'INVALID_INPUT' }
                continue
            }

            $zaloProcs = @(Get-Process -Name 'Zalo' -ErrorAction SilentlyContinue)
            if ($zaloProcs.Count -eq 0) {
                Write-Host "[!] Zalo PC chua mo." -ForegroundColor Red
                Send-JsonResponse -Response $res -StatusCode 200 -Body @{
                    ok = $false
                    code = 'ZALO_NOT_OPEN'
                    message = 'Bạn hãy mở zalo trước khi gửi tin cho khách'
                }
                continue
            }

            [System.Windows.Forms.Clipboard]::SetText($message, [System.Windows.Forms.TextDataFormat]::UnicodeText)
            Focus-RunningZaloWindow | Out-Null

            Start-Process -FilePath ("zalo://conversation?phone=" + $cleanPhone)
            Start-Sleep -Milliseconds 1200

            $focused = $false
            for ($i = 0; $i -lt 5; $i++) {
                Focus-RunningZaloWindow | Out-Null
                Start-Sleep -Milliseconds 200
                if (Test-IsZaloForeground) {
                    $focused = $true
                    break
                }
            }

            if (-not $focused) {
                Write-Host "[!] Khong tim thay cua so Zalo PC dang mo." -ForegroundColor Red
                Send-JsonResponse -Response $res -StatusCode 200 -Body @{
                    ok = $false
                    code = 'ZALO_NOT_OPEN'
                    message = 'Bạn hãy mở zalo trước khi gửi tin cho khách'
                }
                continue
            }

            [System.Windows.Forms.Clipboard]::SetText($message, [System.Windows.Forms.TextDataFormat]::UnicodeText)
            Start-Sleep -Milliseconds 150
            [System.Windows.Forms.SendKeys]::SendWait('^v')

            Write-Host "[OK] Da mo Zalo ($cleanPhone) va dan tin nhan. Cho nhan vien bam Gui." -ForegroundColor Green
            Send-JsonResponse -Response $res -StatusCode 200 -Body @{ ok = $true }
        } catch {
            Write-Host "[LOI] $($_.Exception.Message)" -ForegroundColor Red
            try {
                Send-JsonResponse -Response $res -StatusCode 500 -Body @{ ok = $false; code = 'ERROR' }
            } catch {}
        }
    }
} finally {
    if ($listener.IsListening) { $listener.Stop() }
    $listener.Close()
}
