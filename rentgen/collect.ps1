param($sync)
# Gathering hardware facts about the laptop. Runs in the background (a separate runspace) and
# drops results piece by piece into $sync.parts - the UI shows each one as it appears.
# Every section has its own try/catch: one broken part must not take down the whole report.

$ErrorActionPreference = 'Stop'

function Set-Part([string]$name, $value) { $sync.parts[$name] = $value }
function Stage([string]$text) { $sync.stage = $text }
function S($v) { if ($null -eq $v) { '' } else { ([string]$v).Trim() } }
function Dec16($arr) {
    if (-not $arr) { return '' }
    (-join ($arr | Where-Object { $_ -ne 0 } | ForEach-Object { [char][int]$_ })).Trim()
}
function Run([string]$name, [scriptblock]$block) {
    $t0 = [DateTime]::Now
    try { & $block }
    catch { [void]$sync.errors.Add(('{0}: {1}' -f $name, $_.Exception.Message)) }
    $sync.timing[$name] = [int]([DateTime]::Now - $t0).TotalMilliseconds
}
function DateStr($d) { if ($d -is [datetime]) { $d.ToString('yyyy-MM-dd') } else { '' } }

$script:vendor = ''
$script:devs = $null

# ---------------------------------------------------------------- system and BIOS
Stage 'Reading BIOS and nameplate'
Run 'system' {
    $cs   = Get-CimInstance Win32_ComputerSystem
    $bios = Get-CimInstance Win32_BIOS
    $prod = Get-CimInstance Win32_ComputerSystemProduct
    $enc  = Get-CimInstance Win32_SystemEnclosure | Select-Object -First 1
    $bb   = Get-CimInstance Win32_BaseBoard | Select-Object -First 1

    $man = S $cs.Manufacturer
    $script:vendor = switch -Regex ($man) {
        'Dell'            { 'Dell'; break }
        'LENOVO'          { 'Lenovo'; break }
        'HP|Hewlett'      { 'HP'; break }
        'FUJITSU'         { 'Fujitsu'; break }
        'ASUS'            { 'ASUS'; break }
        'Acer'            { 'Acer'; break }
        'Microsoft'       { 'Microsoft'; break }
        'Panasonic'       { 'Panasonic'; break }
        'TOSHIBA|Dynabook' { 'Toshiba'; break }
        'Samsung'         { 'Samsung'; break }
        'MSI|Micro-Star'  { 'MSI'; break }
        default           { $man }
    }
    $model = S $cs.Model
    $mtm = S $cs.SystemSKUNumber
    # On Lenovo, Model holds the machine type (e.g. 20L5CTO1WW) and the human name is in Version.
    if ($script:vendor -eq 'Lenovo' -and (S $prod.Version)) { $mtm = $model; $model = S $prod.Version }

    Set-Part 'system' ([ordered]@{
        vendor       = $script:vendor
        manufacturer = $man
        model        = $model
        mtm          = $mtm
        family       = S $cs.SystemFamily
        serial       = S $bios.SerialNumber
        biosVersion  = S $bios.SMBIOSBIOSVersion
        biosDate     = DateStr $bios.ReleaseDate
        boardModel   = S $bb.Product
        boardSerial  = S $bb.SerialNumber
        uuid         = S $prod.UUID
        chassis      = @($enc.ChassisTypes | ForEach-Object { [int]$_ })
        assetTag     = S $enc.SMBIOSAssetTag
        firmware     = S $env:firmware_type
        computerName = S $env:COMPUTERNAME
        ramBytes     = [int64]$cs.TotalPhysicalMemory
    })
}

# ---------------------------------------------------------------- processor
Stage 'Looking at the processor'
Run 'cpu' {
    $cpus = @(Get-CimInstance Win32_Processor)
    $c = $cpus[0]
    Set-Part 'cpu' ([ordered]@{
        name    = ((S $c.Name) -replace '\s+', ' ')
        maker   = S $c.Manufacturer
        cores   = [int](($cpus | Measure-Object -Property NumberOfCores -Sum).Sum)
        threads = [int](($cpus | Measure-Object -Property NumberOfLogicalProcessors -Sum).Sum)
        baseMHz = [int]$c.MaxClockSpeed
        sockets = $cpus.Count
        l2KB    = [int]$c.L2CacheSize
        l3KB    = [int]$c.L3CacheSize
        virt    = [bool]$c.VirtualizationFirmwareEnabled
    })
}

# ---------------------------------------------------------------- memory
Stage 'Counting memory'
Run 'memory' {
    $types = @{ 20 = 'DDR'; 21 = 'DDR2'; 24 = 'DDR3'; 26 = 'DDR4'; 27 = 'LPDDR'; 28 = 'LPDDR2'; 29 = 'LPDDR3'; 30 = 'LPDDR4'; 34 = 'DDR5'; 35 = 'LPDDR5' }
    $mods = @(Get-CimInstance Win32_PhysicalMemory)
    $arrs = @(Get-CimInstance Win32_PhysicalMemoryArray | Where-Object { $_.Use -eq 3 -or $null -eq $_.Use })
    $list = @(foreach ($m in $mods) {
        $t = $types[[int]$m.SMBIOSMemoryType]
        if (-not $t) { $t = $types[[int]$m.MemoryType] }
        $mhz = [int]$m.ConfiguredClockSpeed
        if (-not $mhz) { $mhz = [int]$m.Speed }
        [ordered]@{
            slot       = S $m.DeviceLocator
            bank       = S $m.BankLabel
            gb         = [math]::Round([double]$m.Capacity / 1GB, 1)
            mhz        = $mhz
            ratedMHz   = [int]$m.Speed
            type       = S $t
            maker      = S $m.Manufacturer
            part       = S $m.PartNumber
            serial     = S $m.SerialNumber
            formFactor = [int]$m.FormFactor
        }
    })
    $slots = [int](($arrs | Measure-Object -Property MemoryDevices -Sum).Sum)
    $maxKB = [double](($arrs | Measure-Object -Property MaxCapacityEx -Sum).Sum)
    if (-not $maxKB) { $maxKB = [double](($arrs | Measure-Object -Property MaxCapacity -Sum).Sum) }
    Set-Part 'memory' ([ordered]@{
        modules = $list
        totalGB = [math]::Round((($list | ForEach-Object { $_.gb }) | Measure-Object -Sum).Sum, 1)
        slots   = $slots
        maxGB   = [math]::Round($maxKB / 1MB)
    })
}

# ---------------------------------------------------------------- storage
Stage 'Querying storage'
Run 'disks' {
    $smartDenied = $false
    $pds = @(Get-PhysicalDisk)
    $list = @(foreach ($d in $pds) {
        $rel = $null
        try { $rel = $d | Get-StorageReliabilityCounter -ErrorAction Stop }
        catch { $smartDenied = $true }
        $o = [ordered]@{
            name     = S $d.FriendlyName
            serial   = S $d.SerialNumber
            sizeGB   = [math]::Round([double]$d.Size / 1e9)
            media    = S $d.MediaType
            bus      = S $d.BusType
            health   = S $d.HealthStatus
            op       = (@($d.OperationalStatus | ForEach-Object { S $_ }) -join ', ')
            firmware = S $d.FirmwareVersion
            rpm      = [int]$d.SpindleSpeed
            smart    = $false
        }
        if ($rel) {
            $o.smart    = $true
            $o.wear     = $(if ($null -ne $rel.Wear) { [int]$rel.Wear } else { $null })
            $o.tempC    = $(if ($rel.Temperature) { [int]$rel.Temperature } else { $null })
            $o.tempMaxC = $(if ($rel.TemperatureMax) { [int]$rel.TemperatureMax } else { $null })
            $o.hours    = $(if ($null -ne $rel.PowerOnHours) { [int64]$rel.PowerOnHours } else { $null })
            $o.starts   = $(if ($null -ne $rel.StartStopCycleCount) { [int64]$rel.StartStopCycleCount } else { $null })
            $o.readErr  = $(if ($null -ne $rel.ReadErrorsUncorrected) { [int64]$rel.ReadErrorsUncorrected } else { $null })
            $o.writeErr = $(if ($null -ne $rel.WriteErrorsUncorrected) { [int64]$rel.WriteErrorsUncorrected } else { $null })
        }
        $o
    })
    $vols = @(Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | ForEach-Object {
        [ordered]@{ letter = S $_.DeviceID; sizeGB = [math]::Round([double]$_.Size / 1e9); freeGB = [math]::Round([double]$_.FreeSpace / 1e9); fs = S $_.FileSystem; label = S $_.VolumeName }
    })
    Set-Part 'disks' ([ordered]@{ list = $list; volumes = $vols; smartDenied = $smartDenied })
}

# ---------------------------------------------------------------- battery
Stage 'Measuring the battery'
Run 'battery' {
    $bats = New-Object System.Collections.ArrayList
    $xmlPath = Join-Path $env:TEMP ('rentgen-battery-{0}.xml' -f $PID)
    try {
        $null = & powercfg.exe /batteryreport /xml /output $xmlPath 2>&1
        if (Test-Path -LiteralPath $xmlPath) {
            $x = New-Object System.Xml.XmlDocument
            $x.Load($xmlPath)
            foreach ($b in @($x.BatteryReport.Batteries.Battery)) {
                if (-not $b) { continue }
                [void]$bats.Add([ordered]@{
                    id     = S $b.Id
                    maker  = S $b.Manufacturer
                    serial = S $b.SerialNumber
                    chem   = S $b.Chemistry
                    design = [int64](S $b.DesignCapacity)
                    full   = [int64](S $b.FullChargeCapacity)
                    cycles = [int](S $b.CycleCount)
                })
            }
        }
    } finally { Remove-Item -LiteralPath $xmlPath -Force -ErrorAction SilentlyContinue }

    if ($bats.Count -eq 0) {
        # fallback: straight from ACPI via WMI
        $st = @(Get-CimInstance -Namespace root\wmi -ClassName BatteryStaticData -ErrorAction SilentlyContinue)
        $fc = @(Get-CimInstance -Namespace root\wmi -ClassName BatteryFullChargedCapacity -ErrorAction SilentlyContinue)
        $cc = @(Get-CimInstance -Namespace root\wmi -ClassName BatteryCycleCount -ErrorAction SilentlyContinue)
        for ($i = 0; $i -lt $st.Count; $i++) {
            [void]$bats.Add([ordered]@{
                id     = S $st[$i].DeviceName
                maker  = S $st[$i].ManufactureName
                serial = S $st[$i].SerialNumber
                chem   = ''
                design = [int64]$st[$i].DesignedCapacity
                full   = $(if ($i -lt $fc.Count) { [int64]$fc[$i].FullChargedCapacity } else { 0 })
                cycles = $(if ($i -lt $cc.Count) { [int]$cc[$i].CycleCount } else { 0 })
            })
        }
    }
    # design voltage - so we can work out the volts per cell
    try {
        $wb = @(Get-CimInstance Win32_Battery -ErrorAction Stop)
        for ($i = 0; $i -lt $bats.Count -and $i -lt $wb.Count; $i++) { $bats[$i]['designMV'] = [int]$wb[$i].DesignVoltage; $bats[$i]['name'] = S $wb[$i].Name }
    } catch {}
    Set-Part 'battery' @($bats)
}

# ---------------------------------------------------------------- devices (Device Manager)
Stage 'Walking through Device Manager'
Run 'devices' {
    $all = $null
    if ('RentgenPnp' -as [type]) {
        $all = @([RentgenPnp]::List('', $false) | ForEach-Object {
            [pscustomobject]@{ Id = $_.Id; Name = $_.Name; Class = $_.Class; Problem = $_.Problem; Hw = $_.HardwareId; Ids = $_.Ids }
        })
    } else {
        $all = @(Get-CimInstance Win32_PnPEntity | ForEach-Object {
            [pscustomobject]@{ Id = S $_.PNPDeviceID; Name = S $_.Name; Class = S $_.PNPClass; Problem = [int]$_.ConfigManagerErrorCode; Hw = S (@($_.HardwareID))[0]; Ids = ((@($_.HardwareID) + @($_.CompatibleID)) -join '|') }
        })
    }
    $script:devs = $all
    $hw = $all | Where-Object { $_.Id -notmatch '^(ROOT|SW|SWD|BTH|BTHENUM|BTHLE|BTHLEDEVICE)\\' }
    function Names($items) { @($items | ForEach-Object { S $_.Name } | Where-Object { $_ } | Select-Object -Unique) }

    $problems = @($all | Where-Object { $_.Problem -ne 0 -and $_.Problem -ne 45 -and $_.Problem -ne 24 } | ForEach-Object {
        [ordered]@{ name = S $_.Name; id = S $_.Id; hw = S $_.Hw; cls = S $_.Class; code = [int]$_.Problem }
    })
    Set-Part 'devices' ([ordered]@{
        cameras    = @(Names ($hw | Where-Object { $_.Class -eq 'Camera' -or $_.Class -eq 'Image' }))
        bluetooth  = @(Names ($hw | Where-Object { $_.Class -eq 'Bluetooth' }))
        biometric  = @(Names ($hw | Where-Object { $_.Class -eq 'Biometric' }))
        smartcard  = @(Names ($hw | Where-Object { $_.Class -eq 'SmartCardReader' }))
        cardreader = @(Names ($hw | Where-Object { $_.Class -ne 'SmartCardReader' -and $_.Name -match 'card ?reader|SD Host|SDHC|SD/MMC|кардридер' }))
        touchpad   = @(Names ($hw | Where-Object { $_.Name -match 'touch ?pad|сенсорная панель|TrackPoint|Synaptics|ELAN|ALPS' -and $_.Class -match 'HIDClass|Mouse' }))
        touch      = @(Names ($hw | Where-Object { $_.Name -match 'touch ?screen|сенсорный экран' }))
        audio      = @(Names ($hw | Where-Object { $_.Class -eq 'MEDIA' }))
        problems   = $problems
        total      = $all.Count
    })
}

# ---------------------------------------------------------------- display and video
Stage 'Finding the panel and the GPU'
Run 'display' {
    $ids   = @(Get-CimInstance -Namespace root\wmi -ClassName WmiMonitorID -ErrorAction SilentlyContinue)
    $basic = @(Get-CimInstance -Namespace root\wmi -ClassName WmiMonitorBasicDisplayParams -ErrorAction SilentlyContinue)
    $conn  = @(Get-CimInstance -Namespace root\wmi -ClassName WmiMonitorConnectionParams -ErrorAction SilentlyContinue)
    $modes = @(Get-CimInstance -Namespace root\wmi -ClassName WmiMonitorListedSupportedSourceModes -ErrorAction SilentlyContinue)
    $list = @(foreach ($m in $ids) {
        $inst = $m.InstanceName
        $b  = $basic | Where-Object { $_.InstanceName -eq $inst } | Select-Object -First 1
        $c  = $conn  | Where-Object { $_.InstanceName -eq $inst } | Select-Object -First 1
        $md = $modes | Where-Object { $_.InstanceName -eq $inst } | Select-Object -First 1
        $tech = $(if ($c) { [int64]$c.VideoOutputTechnology } else { -1 })
        $w = 0; $h = 0; $hz = 0
        if ($md -and $md.MonitorSourceModes) {
            $idx = [int]$md.PreferredMonitorSourceModeIndex
            $pm = @($md.MonitorSourceModes)[$idx]
            if ($pm) {
                $w = [int]$pm.HorizontalActivePixels; $h = [int]$pm.VerticalActivePixels
                if ($pm.VerticalRefreshRateDenominator) { $hz = [math]::Round([double]$pm.VerticalRefreshRateNumerator / [double]$pm.VerticalRefreshRateDenominator) }
            }
        }
        $cmW = $(if ($b) { [int]$b.MaxHorizontalImageSize } else { 0 })
        $cmH = $(if ($b) { [int]$b.MaxVerticalImageSize } else { 0 })
        [ordered]@{
            maker    = Dec16 $m.ManufacturerName
            product  = Dec16 $m.ProductCodeID
            name     = Dec16 $m.UserFriendlyName
            serial   = Dec16 $m.SerialNumberID
            year     = [int]$m.YearOfManufacture
            internal = ($tech -eq 6 -or $tech -eq 11 -or $tech -eq 13 -or $tech -eq 2147483648 -or $tech -eq -2147483648)
            tech     = $tech
            cmW      = $cmW
            cmH      = $cmH
            w        = $w
            h        = $h
            hz       = $hz
        }
    })

    # GPUs: Win32_VideoController takes about seven seconds to think on hybrid graphics,
    # so we take the list from Device Manager, and memory and driver from the registry.
    $reg = @{}
    Get-ChildItem 'HKLM:\SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}' -ErrorAction SilentlyContinue |
        Where-Object { $_.PSChildName -match '^\d{4}$' } | ForEach-Object {
            try {
                $p = Get-ItemProperty -LiteralPath $_.PSPath -ErrorAction Stop
                $q = $p.'HardwareInformation.qwMemorySize'
                if ($null -eq $q) { $q = $p.'HardwareInformation.MemorySize' }
                if ($q -is [byte[]]) { $q = $(if ($q.Length -ge 8) { [BitConverter]::ToInt64($q, 0) } else { [BitConverter]::ToUInt32($q, 0) }) }
                if ($p.DriverDesc) { $reg[[string]$p.DriverDesc] = @{ mem = [int64]$q; drv = S $p.DriverVersion } }
            } catch {}
        }
    # We look for the GPU by its PCI class code (CC_03xx): a device always has it, even with no driver.
    # Windows assigns the "Display" class only once a driver is installed - a discrete NVIDIA/AMD GPU
    # with no driver would otherwise hide under "Other devices".
    $vendors = @{ '8086' = 'Intel'; '10DE' = 'NVIDIA'; '1002' = 'AMD'; '1022' = 'AMD'; '1414' = 'Microsoft'; '15AD' = 'VMware'; '80EE' = 'VirtualBox'; '1AB8' = 'Parallels'; '5333' = 'S3'; '1039' = 'SiS'; '102B' = 'Matrox'; '1A03' = 'ASPEED' }
    $gpuDevs = @()
    $src = @($script:devs | Where-Object { $_.Id -like 'PCI\*' -and ($_.Ids -match '(^|[|&\\])CC_03' -or $_.Class -eq 'Display') })
    foreach ($dv in $src) {
        $ven = $(if ($dv.Id -match 'VEN_([0-9A-F]{4})') { $Matches[1].ToUpperInvariant() } else { '' })
        $dev = $(if ($dv.Id -match 'DEV_([0-9A-F]{4})') { $Matches[1].ToUpperInvariant() } else { '' })
        $nm = S $dv.Name
        $basic = $nm -match 'Basic Display|Базовый видеоадаптер'
        $noDrv = ($dv.Class -ne 'Display') -or $basic -or ([int]$dv.Problem -eq 28)
        $vn = $vendors[$ven]; if (-not $vn) { $vn = "VEN_$ven" }
        $gpuDevs += @{ name = $(if ($noDrv) { "$vn (DEV_$dev)" } else { $nm }); pnpName = $nm; err = [int]$dv.Problem; noDriver = [bool]$noDrv; basic = [bool]$basic; ven = $ven; dev = $dev }
    }
    if (-not $gpuDevs.Count) {
        $gpuDevs = @(Get-CimInstance Win32_VideoController | ForEach-Object { @{ name = S $_.Name; pnpName = S $_.Name; err = [int]$_.ConfigManagerErrorCode; noDriver = ((S $_.Name) -match 'Basic Display|Базовый видеоадаптер'); basic = $false; ven = ''; dev = '' } })
    }
    $gpus = @(foreach ($g in $gpuDevs) {
        $r = $(if ($g.noDriver) { $null } else { $reg[$g.pnpName] })
        [ordered]@{
            name     = $g.name
            driver   = $(if ($r) { $r.drv } else { '' })
            vramMB   = $(if ($r -and $r.mem) { [int]([double]$r.mem / 1MB) } else { 0 })
            err      = $g.err
            noDriver = $g.noDriver
            basic    = $g.basic
            ven      = $g.ven
            dev      = $g.dev
            pnpName  = $g.pnpName
        }
    })
    Set-Part 'display' ([ordered]@{ monitors = $list; gpus = $gpus })
}

# ---------------------------------------------------------------- network
Stage 'Checking Wi-Fi and the network'
Run 'network' {
    $seen = @{}
    $list = @(Get-NetAdapter -Physical -ErrorAction Stop | Where-Object { $_.Status -ne 'Not Present' } | ForEach-Object {
        $media = S $_.PhysicalMediaType
        $ndis = [int]$_.NdisPhysicalMedium
        $desc = S $_.InterfaceDescription
        $kind = 'other'
        if ($ndis -eq 9 -or $media -match '802\.11' -or $desc -match 'Wi-?Fi|Wireless|WLAN|802\.11') { $kind = 'wifi' }
        if ($ndis -eq 14 -or $media -eq '802.3') { $kind = 'eth' }
        if ($ndis -eq 8 -or $media -match 'Wireless WAN') { $kind = 'wwan' }
        if ($ndis -eq 10 -or $media -match 'Bluetooth') { $kind = 'bt' }
        if (-not $seen.ContainsKey($desc)) {
            $seen[$desc] = 1
            [ordered]@{ name = S $_.Name; desc = $desc; mac = S $_.MacAddress; status = S $_.Status; kind = $kind; speed = S $_.LinkSpeed }
        }
    })
    Set-Part 'network' $list
}

# ---------------------------------------------------------------- Windows
Stage 'Looking at Windows'
Run 'os' {
    $os = Get-CimInstance Win32_OperatingSystem
    $cv = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion'
    Set-Part 'os' ([ordered]@{
        caption   = S $os.Caption
        version   = S $os.Version
        build     = ('{0}.{1}' -f (S $cv.CurrentBuild), (S $cv.UBR))
        display   = S $cv.DisplayVersion
        arch      = S $os.OSArchitecture
        installed = DateStr $os.InstallDate
        user      = S $os.RegisteredUser
        lang      = S (Get-UICulture).Name
    })
}

# ---------------------------------------------------------------- security and "surprises"
Stage 'Looking for BIOS passwords, BitLocker and other surprises'
Run 'security' {
    $sec = [ordered]@{ admin = [bool]$sync.isAdmin; firmware = S $env:firmware_type }

    $adm = [bool]$sync.isAdmin
    if ($adm) { try { $sec.secureBoot = [bool](Confirm-SecureBootUEFI -ErrorAction Stop) }
    catch { $sec.secureBoot = $null; if ($_.Exception.GetType().Name -match 'PlatformNotSupported') { $sec.secureBoot = 'legacy' } } }

    if ($adm) { try {
        $t = Get-CimInstance -Namespace root\cimv2\Security\MicrosoftTpm -ClassName Win32_Tpm -ErrorAction Stop | Select-Object -First 1
        if ($t) { $sec.tpm = [ordered]@{ present = $true; enabled = [bool]$t.IsEnabled_InitialValue; spec = S $t.SpecVersion; maker = S $t.ManufacturerIdTxt } }
        else { $sec.tpm = [ordered]@{ present = $false } }
    } catch { $sec.tpm = $null } }

    try {
        $sh = New-Object -ComObject Shell.Application
        $v = $sh.NameSpace('C:').Self.ExtendedProperty('System.Volume.BitLockerProtection')
        if ($null -ne $v) { $sec.bitlocker = [int]$v }
    } catch {}

    # BIOS passwords - only for vendors that expose a stock WMI interface.
    $pw = $null
    if ($adm) { try {
        switch ($script:vendor) {
            'Lenovo' {
                $s = Get-CimInstance -Namespace root\wmi -ClassName Lenovo_BiosPasswordSettings -ErrorAction Stop | Select-Object -First 1
                $st = [int]$s.PasswordState
                $pw = [ordered]@{ source = 'Lenovo WMI'; admin = [bool]($st -band 2); poweron = [bool]($st -band 1); hdd = [bool]($st -band 4); sysmgmt = [bool]($st -band 64) }
            }
            'HP' {
                $p = @(Get-CimInstance -Namespace root\HP\InstrumentedBIOS -ClassName HP_BIOSPassword -ErrorAction Stop)
                $setup = $p | Where-Object { $_.Name -match 'Setup' } | Select-Object -First 1
                $pow   = $p | Where-Object { $_.Name -match 'Power-On' } | Select-Object -First 1
                $pw = [ordered]@{ source = 'HP BIOS WMI'; admin = [bool]($setup -and [int]$setup.IsSet -eq 1); poweron = [bool]($pow -and [int]$pow.IsSet -eq 1) }
            }
            'Dell' {
                $p = @(Get-CimInstance -Namespace root\dcim\sysman\wmisecurity -ClassName PasswordObject -ErrorAction Stop)
                $a = $p | Where-Object { $_.NameId -eq 'Admin' } | Select-Object -First 1
                $s = $p | Where-Object { $_.NameId -eq 'System' } | Select-Object -First 1
                $pw = [ordered]@{ source = 'Dell BIOS WMI'; admin = [bool]($a -and [int]$a.IsPasswordSet -eq 1); poweron = [bool]($s -and [int]$s.IsPasswordSet -eq 1) }
            }
        }
    } catch { $pw = $null } }
    $sec.biosPwd = $pw

    # Absolute (Computrace): an activated BIOS module drops an agent into System32.
    $abs = @()
    foreach ($f in 'rpcnet.exe', 'rpcnetp.exe') { if (Test-Path -LiteralPath (Join-Path $env:windir "System32\$f")) { $abs += $f } }
    if (Get-Service -Name 'rpcnet*' -ErrorAction SilentlyContinue) { $abs += 'rpcnet service' }
    $sec.absolute = $abs
    Set-Part 'security' $sec
}

# ---------------------------------------------------------------- Windows license (slow - saved for last)
Stage 'Checking Windows activation'
Run 'license' {
    $lic = [ordered]@{}
    try {
        $sls = Get-CimInstance SoftwareLicensingService -ErrorAction Stop
        $k = S $sls.OA3xOriginalProductKey
        if ($k) { $lic.oa3 = ('XXXXX-XXXXX-XXXXX-XXXXX-' + $k.Substring([Math]::Max(0, $k.Length - 5))) }
        $lic.oa3desc = S $sls.OA3xOriginalProductKeyDescription
    } catch {}
    $p = Get-CimInstance SoftwareLicensingProduct -Filter "ApplicationID='55c92734-d682-4d71-983e-d6ec3f16059f' AND PartialProductKey IS NOT NULL" -ErrorAction Stop | Select-Object -First 1
    if ($p) {
        $desc = S $p.Description
        $lic.status  = [int]$p.LicenseStatus
        $lic.name    = S $p.Name
        $lic.partial = S $p.PartialProductKey
        $lic.channel = $(if ($desc -match '([A-Z_]+) channel') { $Matches[1] } else { $desc })
    }
    Set-Part 'license' $lic
}

Stage 'Done'
$sync.done = $true
