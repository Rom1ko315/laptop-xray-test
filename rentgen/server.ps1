param([switch]$NoElevate, [switch]$NoBrowser, [int]$Port = 0)
# Laptop-xray-test — local laptop-inspection server.
# Listens on 127.0.0.1 only, serves the page from web\, gathers hardware facts
# and saves reports into the "reports" folder next to START.cmd.

$ErrorActionPreference = 'Stop'
$Here    = $PSScriptRoot
$KitRoot = Split-Path -Parent $Here
$Web     = [IO.Path]::GetFullPath((Join-Path $Here 'web'))
try { $host.UI.RawUI.WindowTitle = 'Laptop-xray-test' } catch {}

# ------------------------------------------------------------------ administrator rights
$IsAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $IsAdmin -and -not $NoElevate) {
    try {
        $argList = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ('"{0}"' -f $PSCommandPath), '-NoElevate')
        if ($NoBrowser) { $argList += '-NoBrowser' }
        Start-Process -FilePath 'powershell.exe' -Verb RunAs -ArgumentList $argList -ErrorAction Stop | Out-Null
        exit
    } catch {
        Write-Host ''
        Write-Host '  Administrator rights were not granted - running without them.' -ForegroundColor Yellow
        Write-Host '  Unavailable: disk SMART, TPM, Secure Boot and BIOS passwords.' -ForegroundColor Yellow
    }
}

# ------------------------------------------------------------------ encodings and helpers
$Utf8   = New-Object System.Text.UTF8Encoding($false)
$Utf8Bom = New-Object System.Text.UTF8Encoding($true)
$Latin1 = [System.Text.Encoding]::GetEncoding(28591)

function S($v) { if ($null -eq $v) { '' } else { ([string]$v).Trim() } }
function Safe-Name([string]$s, [string]$fallback = 'unnamed') {
    $s = (S $s) -replace '[\\/:*?"<>|\x00-\x1f]', '_'
    $s = $s.Trim(' ', '.')
    if (-not $s) { return $fallback }
    if ($s.Length -gt 90) { $s = $s.Substring(0, 90) }
    $s
}
function Json($obj) { $Utf8.GetBytes((ConvertTo-Json -InputObject $obj -Depth 12 -Compress)) }

# ------------------------------------------------------------------ reports folder
function Get-ReportsDir {
    $candidates = @((Join-Path $KitRoot 'reports'), (Join-Path ([Environment]::GetFolderPath('Desktop')) 'Laptop-xray-test reports'))
    foreach ($d in $candidates) {
        try {
            if (-not (Test-Path -LiteralPath $d)) { New-Item -ItemType Directory -Path $d -Force | Out-Null }
            $probe = Join-Path $d '.probe'
            [IO.File]::WriteAllText($probe, 'ok')
            Remove-Item -LiteralPath $probe -Force
            return $d
        } catch {}
    }
    throw 'Could not find a place to save reports.'
}
$Reports = Get-ReportsDir
$SettingsFile = Join-Path $Reports 'settings.json'
$script:LastDir = $Reports

# ------------------------------------------------------------------ fast device access (SetupAPI)
$NativeOk = $false
try {
    if (-not ('RentgenPnp' -as [type])) { Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $Here 'native.cs'))) }
    $NativeOk = $true
} catch {
    Write-Host '  (SetupAPI unavailable - the device list will come from WMI, slower)' -ForegroundColor DarkGray
}

$WifiOk = $false
try {
    if (-not ('RentgenWifi' -as [type])) { Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $Here 'wifi.cs'))) }
    $WifiOk = $true
} catch {
    Write-Host '  (WLAN API unavailable - the Wi-Fi test will be limited)' -ForegroundColor DarkGray
}

# ------------------------------------------------------------------ background hardware collection
$sync = [hashtable]::Synchronized(@{
    parts   = [hashtable]::Synchronized(@{})
    errors  = [System.Collections.ArrayList]::Synchronized((New-Object System.Collections.ArrayList))
    timing  = [hashtable]::Synchronized(@{})
    stage   = 'Starting'
    done    = $false
    isAdmin = $IsAdmin
})
function New-StaRunspace {
    $rs = [runspacefactory]::CreateRunspace()
    $rs.ApartmentState = 'STA'
    $rs.ThreadOptions = 'ReuseThread'
    $rs.Open()
    $rs
}
$collectRs = New-StaRunspace
$collectPs = [powershell]::Create()
$collectPs.Runspace = $collectRs
[void]$collectPs.AddScript([IO.File]::ReadAllText((Join-Path $Here 'collect.ps1'))).AddArgument($sync)
$collectAsync = $collectPs.BeginInvoke()

# ------------------------------------------------------------------ sensors (frequency, temperature, battery) - also in the background
$sens = [hashtable]::Synchronized(@{ stop = $false; lastAsk = [DateTime]::MinValue; data = @{}; isAdmin = $IsAdmin })
$sensorScript = {
    param($sens)
    $ErrorActionPreference = 'Stop'
    while (-not $sens.stop) {
        if (([DateTime]::Now - $sens.lastAsk).TotalSeconds -gt 8) { Start-Sleep -Milliseconds 250; continue }
        $t0 = [DateTime]::Now
        $o = @{ t = [DateTimeOffset]::Now.ToUnixTimeMilliseconds() }
        try {
            $p = Get-CimInstance Win32_PerfFormattedData_Counters_ProcessorInformation -Filter "Name='_Total'"
            $o.perf = [int]$p.PercentProcessorPerformance
            $o.load = [int]$p.PercentProcessorTime
        } catch {}
        try {
            $temps = @()
            foreach ($z in @(Get-CimInstance Win32_PerfFormattedData_Counters_ThermalZoneInformation)) {
                $k = $(if ($z.HighPrecisionTemperature) { [double]$z.HighPrecisionTemperature / 10 } else { [double]$z.Temperature })
                $c = [math]::Round($k - 273.15, 1)
                if ($c -gt 5 -and $c -lt 130) { $temps += $c }
            }
            if (-not $temps.Count -and $sens.isAdmin) {
                foreach ($z in @(Get-CimInstance -Namespace root\wmi -ClassName MSAcpi_ThermalZoneTemperature)) {
                    $c = [math]::Round([double]$z.CurrentTemperature / 10 - 273.15, 1)
                    if ($c -gt 5 -and $c -lt 130) { $temps += $c }
                }
            }
            $o.temps = $temps
        } catch {}
        try {
            $b = Get-CimInstance -Namespace root\wmi -ClassName BatteryStatus | Select-Object -First 1
            if ($b) {
                $o.ac = [bool]$b.PowerOnline
                $o.charging = [bool]$b.Charging
                $o.dischargeMW = [int]$b.DischargeRate
                $o.chargeMW = [int]$b.ChargeRate
                $o.remainMWh = [int]$b.RemainingCapacity
                $o.mV = [int]$b.Voltage
                $o.critical = [bool]$b.Critical
                $o.discharging = [bool]$b.Discharging
            }
        } catch {}
        try {
            $wb = Get-CimInstance Win32_Battery | Select-Object -First 1
            if ($wb) { $o.pct = [int]$wb.EstimatedChargeRemaining; if ($null -eq $o.ac) { $o.ac = ([int]$wb.BatteryStatus -eq 2) } }
        } catch {}
        $o.ms = [int]([DateTime]::Now - $t0).TotalMilliseconds
        $sens.data = $o
        $left = 900 - $o.ms
        if ($left -gt 50) { Start-Sleep -Milliseconds $left }
    }
}
$sensRs = New-StaRunspace
$sensPs = [powershell]::Create()
$sensPs.Runspace = $sensRs
[void]$sensPs.AddScript($sensorScript).AddArgument($sens)
$sensAsync = $sensPs.BeginInvoke()

# ------------------------------------------------------------------ API handlers
function Get-Info {
    $parts = [ordered]@{}
    $root = $sync.parts.SyncRoot
    [System.Threading.Monitor]::Enter($root)
    try { $keys = @($sync.parts.Keys) } finally { [System.Threading.Monitor]::Exit($root) }
    foreach ($k in $keys) { $parts[$k] = $sync.parts[$k] }
    [ordered]@{
        ready   = [bool]$sync.done
        stage   = [string]$sync.stage
        isAdmin = $IsAdmin
        native  = $NativeOk
        reports = $Reports
        errors  = @($sync.errors)
        parts   = $parts
    }
}

# ------------------------------------------------------------------ Wi-Fi
$script:Nlm = $null
function Get-Internet {
    try {
        if (-not $script:Nlm) { $script:Nlm = [Activator]::CreateInstance([Type]::GetTypeFromCLSID([Guid]'DCB00C01-570F-4A9B-8D69-199FDBA5723B')) }
        return [bool]$script:Nlm.IsConnectedToInternet      # the Windows NCSI service's answer; we never reach out to the internet ourselves
    } catch { return $null }
}
function Get-Wifi([bool]$scan) {
    if (-not $WifiOk) { return [ordered]@{ ok = $false; error = 'WLAN API unavailable' } }
    $r = [RentgenWifi]::Query($scan, $true)
    [ordered]@{
        ok = $true; openErr = $r.OpenErr; enumErr = $r.EnumErr; bssErr = $r.BssErr; scanErr = $r.ScanErr
        internet = (Get-Internet)
        ifaces = @($r.Ifaces | ForEach-Object {
            [ordered]@{ desc = $_.Desc; state = $_.State; radioSw = $_.RadioSw; radioHw = $_.RadioHw; connected = $_.Connected
                ssid = $_.Ssid; bssid = $_.Bssid; phy = $_.Phy; quality = $_.Quality; rxKbps = $_.RxKbps; txKbps = $_.TxKbps
                channel = $_.Channel; rssi = $_.Rssi; connErr = $_.ConnErr; rssiErr = $_.RssiErr }
        })
        networks = @($r.Networks | ForEach-Object { [ordered]@{ ssid = $_.Ssid; bssid = $_.Bssid; rssi = $_.Rssi; quality = $_.Quality; freq = $_.FreqKHz; phy = $_.Phy } })
    }
}
$script:Gw = $null; $script:GwAt = [DateTime]::MinValue
function Ping-Gateway {
    if (-not $script:Gw -or ([DateTime]::Now - $script:GwAt).TotalSeconds -gt 15) {
        $script:Gw = $null
        foreach ($ni in [System.Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces()) {
            if ([string]$ni.NetworkInterfaceType -ne 'Wireless80211' -or [string]$ni.OperationalStatus -ne 'Up') { continue }
            foreach ($g in $ni.GetIPProperties().GatewayAddresses) {
                if ([string]$g.Address.AddressFamily -eq 'InterNetwork' -and $g.Address.ToString() -ne '0.0.0.0') { $script:Gw = $g.Address; break }
            }
            if ($script:Gw) { break }
        }
        $script:GwAt = [DateTime]::Now
    }
    if (-not $script:Gw) { return [ordered]@{ ok = $false; error = 'Wi-Fi has no gateway: the laptop is not connected to a network' } }
    $p = New-Object System.Net.NetworkInformation.Ping
    try { $rep = $p.Send($script:Gw, 1000) } finally { $p.Dispose() }
    [ordered]@{ ok = $true; gw = $script:Gw.ToString(); status = [string]$rep.Status; ms = $(if ([string]$rep.Status -eq 'Success') { [int]$rep.RoundtripTime } else { $null }) }
}

# ------------------------------------------------------------------ TestMem5
# TM5 is an old ANSI program: it reads the config path in bin\Cfg.link byte by byte and may not
# understand a non-ASCII path (the kit folder on a flash drive). So before launching we copy it to C:\ProgramData\Rentgen\tm5.
$Cp1251 = [System.Text.Encoding]::GetEncoding(1251)
$Tm5Src = Join-Path $KitRoot 'tm5'
$script:Tm5 = $null
function Get-Tm5Presets {
    $list = @()
    foreach ($f in @(Get-ChildItem -LiteralPath (Join-Path $Tm5Src 'bin') -Filter '*.cfg' -ErrorAction SilentlyContinue)) {
        $t = $Cp1251.GetString([IO.File]::ReadAllBytes($f.FullName))
        $name = $(if ($t -match '(?m)^Config Name=(.*)$') { $Matches[1].Trim() } else { $f.BaseName })
        $author = $(if ($t -match '(?m)^Config Author=(.*)$') { $Matches[1].Trim() } else { '' })
        $cycles = $(if ($t -match '(?m)^Cycles=(\d+)') { [int]$Matches[1] } else { 0 })
        $list += [ordered]@{ file = $f.Name; name = $name; author = $author; cycles = $cycles }
    }
    $list
}
function Read-Tm5Log([string]$dir) {
    $log = Join-Path $dir 'Log.txt'
    if (-not (Test-Path -LiteralPath $log)) { return $null }
    # TM5 keeps the log open for writing - read it with shared access, the way Notepad does
    $bytes = $null
    try {
        $fs = [IO.File]::Open($log, [IO.FileMode]::Open, [IO.FileAccess]::Read, ([IO.FileShare]::ReadWrite -bor [IO.FileShare]::Delete))
        try { $ms = New-Object IO.MemoryStream; $fs.CopyTo($ms); $bytes = $ms.ToArray() } finally { $fs.Dispose() }
    } catch { return $null }
    $text = $Cp1251.GetString($bytes)
    $i = $text.LastIndexOf('========= TestMem5 Log File')
    if ($i -lt 0) { $i = $text.LastIndexOf('TestMem5 Log File') }
    $block = $(if ($i -ge 0) { $text.Substring($i) } else { $text }).Trim()
    # TM5's log language follows its config (English or Russian), so match both wordings
    $errors = @([regex]::Matches($block, '(?:Ошибка в тесте|Error in test)\s*(\d+)\D+(\d+)') | ForEach-Object { [ordered]@{ test = [int]$_.Groups[1].Value; sec = [int]$_.Groups[2].Value } })
    [ordered]@{
        finished = [bool]($block -match 'закончена|finished|completed')
        clean    = [bool]($block -match 'без ошибок|no errors|without errors')
        duration = $(if ($block -match '(?:закончена через|finished in|completed in)\s*([^\r\n,]+)') { $Matches[1].Trim() } else { '' })
        compat   = [bool]($block -match 'совместимости|compatibility')
        size     = $(if ($block -match '(?:Начало проверки в|Started at)[^,\r\n]*,\s*([^\r\n]+)') { $Matches[1].Trim() } else { '' })
        errors   = $errors
        text     = $block
    }
}
function Get-Tm5Status {
    $avail = (Test-Path -LiteralPath (Join-Path $Tm5Src 'TM5.exe')) -and (Test-Path -LiteralPath (Join-Path $Tm5Src 'bin\MT0.dll'))
    $o = [ordered]@{ available = $avail; presets = @(Get-Tm5Presets); run = $null }
    if ($script:Tm5) {
        $r = $script:Tm5
        $alive = $false
        try { $alive = -not $r.proc.HasExited } catch {}
        $o.run = [ordered]@{ preset = $r.preset; name = $r.name; cycles = $r.cycles; running = $alive
            elapsed = [int]([DateTime]::Now - $r.started).TotalSeconds; admin = $IsAdmin; log = (Read-Tm5Log $r.dir) }
    }
    $o
}
function Start-Tm5([string]$preset, [int]$cycles) {
    if ($script:Tm5) { try { if (-not $script:Tm5.proc.HasExited) { return [ordered]@{ ok = $false; error = 'TM5 is already running' } } } catch {} }
    $src = Join-Path $Tm5Src ('bin\' + [IO.Path]::GetFileName($preset))
    if (-not (Test-Path -LiteralPath $src)) { return [ordered]@{ ok = $false; error = 'No such preset' } }
    if ($cycles -lt 1) { $cycles = 1 }
    if ($cycles -gt 20) { $cycles = 20 }
    $dir = $null
    foreach ($d in @((Join-Path $env:ProgramData 'Rentgen\tm5'), (Join-Path $env:SystemDrive 'RentgenTM5'), (Join-Path $env:TEMP 'rentgen-tm5'))) {
        try {
            New-Item -ItemType Directory -Path (Join-Path $d 'bin') -Force | Out-Null
            Copy-Item -LiteralPath (Join-Path $Tm5Src 'TM5.exe') -Destination $d -Force
            Copy-Item -LiteralPath (Join-Path $Tm5Src 'bin\MT0.dll') -Destination (Join-Path $d 'bin') -Force
            $dir = $d
            break
        } catch {}
    }
    if (-not $dir) { return [ordered]@{ ok = $false; error = 'Could not prepare a folder for TM5' } }
    $cfgText = $Cp1251.GetString([IO.File]::ReadAllBytes($src))
    $cfgText = [regex]::Replace($cfgText, '(?m)^Cycles=\d+', "Cycles=$cycles")
    $cfg = Join-Path $dir 'bin\rentgen.cfg'
    [IO.File]::WriteAllBytes($cfg, $Cp1251.GetBytes($cfgText))
    [IO.File]::WriteAllBytes((Join-Path $dir 'bin\Cfg.link'), $Cp1251.GetBytes($cfg))
    Remove-Item -LiteralPath (Join-Path $dir 'Log.txt') -Force -ErrorAction SilentlyContinue
    $name = $(if ($cfgText -match '(?m)^Config Name=(.*)$') { $Matches[1].Trim() } else { $preset })
    $author = $(if ($cfgText -match '(?m)^Config Author=(.*)$') { $Matches[1].Trim() } else { '' })
    $proc = Start-Process -FilePath (Join-Path $dir 'TM5.exe') -WorkingDirectory $dir -PassThru
    $script:Tm5 = @{ proc = $proc; dir = $dir; preset = $preset; name = ($name + $(if ($author) { ' @' + $author } else { '' })); cycles = $cycles; started = [DateTime]::Now }
    [ordered]@{ ok = $true; dir = $dir }
}
function Stop-Tm5 {
    if (-not $script:Tm5) { return [ordered]@{ ok = $true } }
    try {
        $p = $script:Tm5.proc
        if (-not $p.HasExited) { [void]$p.CloseMainWindow(); [void]$p.WaitForExit(2500) }
    } catch {}
    # TM5 spawns one process per thread - finish off every copy from our folder
    $exe = Join-Path $script:Tm5.dir 'TM5.exe'
    Get-Process -Name 'TM5' -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe } | ForEach-Object { try { $_.Kill() } catch {} }
    [ordered]@{ ok = $true }
}

function Get-UsbList {
    $list = @()
    if ($NativeOk) {
        $list = @([RentgenPnp]::List('USB', $true) | Where-Object { $_.Id -match '^USB\\VID_[0-9A-F]{4}&PID_[0-9A-F]{4}' -and $_.Id -notmatch '&MI_' } | ForEach-Object {
            [ordered]@{ id = $_.Id; name = S $_.Name; desc = S $_.BusDesc; cls = S $_.Class; loc = S $_.Location; problem = [int]$_.Problem }
        })
    } else {
        $list = @(Get-CimInstance Win32_PnPEntity -Filter "PNPDeviceID LIKE 'USB%'" | Where-Object { $_.PNPDeviceID -match '^USB\\VID_[0-9A-F]{4}&PID_[0-9A-F]{4}' -and $_.PNPDeviceID -notmatch '&MI_' } | ForEach-Object {
            [ordered]@{ id = S $_.PNPDeviceID; name = S $_.Name; desc = ''; cls = S $_.PNPClass; loc = ''; problem = [int]$_.ConfigManagerErrorCode }
        })
    }
    [ordered]@{ devices = $list }
}

function Read-Settings {
    $s = [ordered]@{ batch = ('Batch ' + (Get-Date).ToString('yyyy-MM-dd')); master = ''; footer = '' }
    if (Test-Path -LiteralPath $SettingsFile) {
        try {
            $j = [IO.File]::ReadAllText($SettingsFile, $Utf8) | ConvertFrom-Json
            foreach ($k in 'batch', 'master', 'footer') { if ($null -ne $j.$k) { $s[$k] = [string]$j.$k } }
        } catch {}
    }
    $s
}

function Get-SettingsInfo([string]$serial) {
    $batches = @()
    $seen = @()
    foreach ($dir in @(Get-ChildItem -LiteralPath $Reports -Directory -ErrorAction SilentlyContinue)) {
        $csv = Join-Path $dir.FullName 'batch.csv'
        if (-not (Test-Path -LiteralPath $csv)) { continue }
        $lines = @()
        try { $lines = @([IO.File]::ReadAllLines($csv, $Utf8)) } catch { continue }
        $batches += [ordered]@{ name = $dir.Name; count = [Math]::Max(0, $lines.Count - 1) }
        if ($serial) {
            foreach ($line in ($lines | Select-Object -Skip 1)) {
                $cols = [regex]::Split($line, ';(?=(?:[^"]*"[^"]*")*[^"]*$)')   # a ";" inside quotes must not split a cell
                if ($cols.Count -gt 4 -and $cols[4].Trim('"') -eq $serial) {
                    $seen += [ordered]@{ batch = $dir.Name; date = $cols[1].Trim('"'); verdict = $(if ($cols.Count -gt 1) { $cols[$cols.Count - 2].Trim('"') } else { '' }) }
                }
            }
        }
    }
    [ordered]@{ settings = (Read-Settings); batches = $batches; seen = $seen; reports = $Reports }
}

function Save-Settings([string]$body) {
    $j = $body | ConvertFrom-Json
    $s = Read-Settings
    foreach ($k in 'batch', 'master', 'footer') { if ($null -ne $j.$k) { $s[$k] = [string]$j.$k } }
    [IO.File]::WriteAllText($SettingsFile, (ConvertTo-Json -InputObject $s), $Utf8)
    [ordered]@{ ok = $true }
}

function Save-Report([string]$body) {
    $d = $body | ConvertFrom-Json
    $dir = Join-Path $Reports (Safe-Name $d.batch 'No batch')
    if (-not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    $base = Safe-Name $d.fileBase 'laptop'
    $htmlPath = Join-Path $dir ($base + '.html')
    $jsonPath = Join-Path $dir ($base + '.json')
    [IO.File]::WriteAllText($htmlPath, [string]$d.html, $Utf8)
    [IO.File]::WriteAllText($jsonPath, [string]$d.json, $Utf8)

    $csv = Join-Path $dir 'batch.csv'
    $id = [string]$d.id
    try {
        $lines = New-Object System.Collections.Generic.List[string]
        if (Test-Path -LiteralPath $csv) {
            foreach ($l in [IO.File]::ReadAllLines($csv, $Utf8)) { if (-not $l.StartsWith($id + ';')) { $lines.Add($l) } }
        }
        if ($lines.Count -eq 0) { $lines.Add([string]$d.csvHeader) }
        $lines.Add([string]$d.csvRow)
        [IO.File]::WriteAllText($csv, (($lines -join "`r`n") + "`r`n"), $Utf8Bom)
    } catch {
        return [ordered]@{ ok = $false; error = 'Could not write batch.csv - it may be open in Excel. Close the file and click Save again.'; html = $htmlPath }
    }
    $script:LastDir = $dir
    [ordered]@{ ok = $true; dir = $dir; html = $htmlPath; json = $jsonPath; csv = $csv }
}

function Open-Path([string]$what) {
    $target = $script:LastDir
    if ($what -eq 'reports') { $target = $Reports }
    $full = [IO.Path]::GetFullPath($target)
    if (-not $full.StartsWith([IO.Path]::GetFullPath($Reports), [StringComparison]::OrdinalIgnoreCase)) { return [ordered]@{ ok = $false } }
    Start-Process -FilePath 'explorer.exe' -ArgumentList ('"{0}"' -f $full)
    [ordered]@{ ok = $true }
}

$Mime = @{
    '.html' = 'text/html; charset=utf-8'; '.js' = 'application/javascript; charset=utf-8'; '.css' = 'text/css; charset=utf-8'
    '.svg' = 'image/svg+xml'; '.png' = 'image/png'; '.ico' = 'image/x-icon'; '.json' = 'application/json; charset=utf-8'; '.woff2' = 'font/woff2'
}

function Handle($req) {
    $p = $req.Path; $m = $req.Method; $q = $req.Query
    $J = 'application/json; charset=utf-8'
    switch ($p) {
        '/api/info'     { return @{ code = 200; type = $J; body = (Json (Get-Info)) } }
        '/api/sensors'  { $sens.lastAsk = [DateTime]::Now; return @{ code = 200; type = $J; body = (Json $sens.data) } }
        '/api/usb'      { return @{ code = 200; type = $J; body = (Json (Get-UsbList)) } }
        '/api/settings' {
            if ($m -eq 'POST') { return @{ code = 200; type = $J; body = (Json (Save-Settings $req.Body)) } }
            return @{ code = 200; type = $J; body = (Json (Get-SettingsInfo $q['serial'])) }
        }
        '/api/save'     { if ($m -eq 'POST') { return @{ code = 200; type = $J; body = (Json (Save-Report $req.Body)) } } }
        '/api/open'     { return @{ code = 200; type = $J; body = (Json (Open-Path $q['what'])) } }
        '/api/wifi'      { return @{ code = 200; type = $J; body = (Json (Get-Wifi ($q['scan'] -eq '1'))) } }
        '/api/wifi/ping' { return @{ code = 200; type = $J; body = (Json (Ping-Gateway)) } }
        '/api/tm5/status' { return @{ code = 200; type = $J; body = (Json (Get-Tm5Status)) } }
        '/api/tm5/start' { return @{ code = 200; type = $J; body = (Json (Start-Tm5 $q['preset'] ([int]$q['cycles']))) } }
        '/api/tm5/stop'  { return @{ code = 200; type = $J; body = (Json (Stop-Tm5)) } }
        '/api/open-settings' {
            $pages = @{ location = 'ms-settings:privacy-location'; wifi = 'ms-settings:network-wifi'; power = 'ms-settings:batterysaver' }
            $u = $pages[[string]$q['page']]
            if ($u) { Start-Process $u }
            return @{ code = 200; type = $J; body = (Json @{ ok = [bool]$u }) }
        }
        '/api/ping'     { $script:LastPing = [DateTime]::Now; $script:SawPing = $true; return @{ code = 200; type = $J; body = (Json @{ ok = $true }) } }
        '/api/quit'     { $script:Quit = $true; return @{ code = 200; type = $J; body = (Json @{ ok = $true }) } }
    }
    if ($p.StartsWith('/api/')) { return @{ code = 404; type = $J; body = (Json @{ error = 'no such address' }) } }

    $rel = $p.TrimStart('/')
    if ($rel -eq '' -or $rel.EndsWith('/')) { $rel += 'index.html' }   # '/' and '/en/' -> their index.html
    $full = [IO.Path]::GetFullPath((Join-Path $Web $rel))
    if (-not $full.StartsWith($Web, [StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path -LiteralPath $full -PathType Leaf)) {
        return @{ code = 404; type = 'text/plain; charset=utf-8'; body = $Utf8.GetBytes('404') }
    }
    $ext = [IO.Path]::GetExtension($full).ToLowerInvariant()
    $type = $Mime[$ext]; if (-not $type) { $type = 'application/octet-stream' }
    @{ code = 200; type = $type; body = [IO.File]::ReadAllBytes($full) }
}

# ------------------------------------------------------------------ tiny HTTP server on TcpListener
# (HttpListener will not bind a port without admin rights, but TcpListener on 127.0.0.1 is allowed)
function Read-Request($stream) {
    $ms = New-Object System.IO.MemoryStream
    $buf = New-Object byte[] 65536
    $deadline = [DateTime]::Now.AddSeconds(5)
    $headerEnd = -1; $len = 0; $head = ''
    while ([DateTime]::Now -lt $deadline) {
        if (-not $stream.DataAvailable) { Start-Sleep -Milliseconds 2; continue }
        $n = $stream.Read($buf, 0, $buf.Length)
        if ($n -le 0) { break }
        $ms.Write($buf, 0, $n)
        if ($headerEnd -lt 0) {
            $text = $Latin1.GetString($ms.GetBuffer(), 0, [int]$ms.Length)
            $headerEnd = $text.IndexOf("`r`n`r`n")
            if ($headerEnd -ge 0) {
                $head = $text.Substring(0, $headerEnd)
                if ($head -match '(?im)^Content-Length:\s*(\d+)') { $len = [int]$Matches[1] }
            }
        }
        if ($headerEnd -ge 0 -and $ms.Length -ge ($headerEnd + 4 + $len)) { break }
    }
    if ($headerEnd -lt 0) { return $null }
    $first = ($head -split "`r`n")[0] -split ' '
    if ($first.Count -lt 2) { return $null }
    $target = $first[1]
    $path = $target; $qs = ''
    $qi = $target.IndexOf('?')
    if ($qi -ge 0) { $path = $target.Substring(0, $qi); $qs = $target.Substring($qi + 1) }
    $query = @{}
    foreach ($kv in $qs.Split('&')) {
        $i = $kv.IndexOf('=')
        if ($i -gt 0) { $query[[Uri]::UnescapeDataString($kv.Substring(0, $i))] = [Uri]::UnescapeDataString($kv.Substring($i + 1).Replace('+', ' ')) }
    }
    $body = ''
    if ($len -gt 0) { $body = $Utf8.GetString($ms.GetBuffer(), $headerEnd + 4, [Math]::Min($len, [int]$ms.Length - $headerEnd - 4)) }
    @{ Method = $first[0].ToUpperInvariant(); Path = [Uri]::UnescapeDataString($path); Query = $query; Body = $body }
}

function Send-Response($stream, $res) {
    $codes = @{ 200 = 'OK'; 400 = 'Bad Request'; 404 = 'Not Found'; 500 = 'Internal Server Error' }
    [byte[]]$body = $res.body
    if ($null -eq $body) { $body = [byte[]]@() }
    $hdr = "HTTP/1.1 {0} {1}`r`nContent-Type: {2}`r`nContent-Length: {3}`r`nCache-Control: no-store`r`nX-Content-Type-Options: nosniff`r`nConnection: close`r`n`r`n" -f $res.code, $codes[[int]$res.code], $res.type, $body.Length
    $hb = [Text.Encoding]::ASCII.GetBytes($hdr)
    $stream.Write($hb, 0, $hb.Length)
    if ($body.Length -gt 0) { $stream.Write($body, 0, $body.Length) }
    $stream.Flush()
}

$listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $Port)
$listener.Start()
$Port = $listener.LocalEndpoint.Port
$Url = "http://127.0.0.1:$Port/"

Write-Host ''
Write-Host '   [#] LAPTOP-XRAY-TEST [#]   laptop inspection' -ForegroundColor Cyan
Write-Host ''
Write-Host ("   Inspection window:  {0}" -f $Url)
Write-Host ("   Reports:            {0}" -f $Reports)
Write-Host ("   Admin rights:       {0}" -f $(if ($IsAdmin) { 'yes' } else { 'no (some facts will be unavailable)' }))
Write-Host ''
Write-Host '   Keep this window open until the inspection is finished.' -ForegroundColor DarkGray
Write-Host ''

if (-not $NoBrowser) {
    $edge = @(
        (Join-Path ${env:ProgramFiles(x86)} 'Microsoft\Edge\Application\msedge.exe'),
        (Join-Path $env:ProgramFiles 'Microsoft\Edge\Application\msedge.exe')
    ) | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -First 1
    if ($edge) {
        $profileDir = Join-Path $env:TEMP 'rentgen-edge'
        $edgeArgs = @(
            "--app=$Url", ('--user-data-dir="{0}"' -f $profileDir), '--no-first-run', '--no-default-browser-check',
            '--start-maximized', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required',
            '--disable-features=Translate,msEdgeSidebarV2,msHubApps', '--disable-sync'
        )
        Start-Process -FilePath $edge -ArgumentList $edgeArgs
    } else {
        Start-Process $Url
    }
}

# ------------------------------------------------------------------ main loop
$clients = New-Object System.Collections.ArrayList
$script:Quit = $false
$script:SawPing = $false
$script:LastPing = [DateTime]::Now
$announcedDone = $false
try {
    while (-not $script:Quit) {
        while ($listener.Pending()) {
            [void]$clients.Add(@{ c = $listener.AcceptTcpClient(); t = [DateTime]::Now })
        }
        $busy = $false
        foreach ($cl in @($clients)) {
            $tcp = $cl.c
            $drop = $false
            try {
                $stream = $tcp.GetStream()
                if ($stream.DataAvailable) {
                    $busy = $true
                    $req = Read-Request $stream
                    if ($req) {
                        try { $res = Handle $req }
                        catch {
                            Write-Host ("   error {0}: {1}" -f $req.Path, $_.Exception.Message) -ForegroundColor Red
                            $res = @{ code = 500; type = 'application/json; charset=utf-8'; body = (Json @{ error = $_.Exception.Message }) }
                        }
                        if (-not $res) { $res = @{ code = 404; type = 'text/plain'; body = $Utf8.GetBytes('404') } }
                        Send-Response $stream $res
                    }
                    $drop = $true
                } elseif (([DateTime]::Now - $cl.t).TotalSeconds -gt 20) {
                    $drop = $true
                }
            } catch { $drop = $true }
            if ($drop) {
                try { $tcp.Client.Shutdown([System.Net.Sockets.SocketShutdown]::Send) } catch {}
                try { $tcp.Close() } catch {}
                $clients.Remove($cl)
            }
        }
        if (-not $announcedDone -and $sync.done) {
            $announcedDone = $true
            Write-Host '   Hardware facts collected.' -ForegroundColor Green
            foreach ($e in @($sync.errors)) { Write-Host "     - $e" -ForegroundColor DarkYellow }
        }
        # window closed - after a minute without a "heartbeat" we shut ourselves down
        if ($script:SawPing -and ([DateTime]::Now - $script:LastPing).TotalSeconds -gt 60) {
            Write-Host '   Inspection window closed - shutting down.' -ForegroundColor DarkGray
            $script:Quit = $true
        }
        if (-not $busy) { Start-Sleep -Milliseconds 10 }
    }
} finally {
    try { $listener.Stop() } catch {}
    $sens.stop = $true
    try { $collectPs.Stop() } catch {}
    try { $sensPs.Stop() } catch {}
    foreach ($x in $collectPs, $sensPs) { try { $x.Dispose() } catch {} }
    foreach ($x in $collectRs, $sensRs) { try { $x.Close() } catch {} }
}
