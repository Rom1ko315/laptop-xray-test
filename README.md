# Laptop-xray-test

[![Download latest release](https://img.shields.io/github/v/release/Rom1ko315/laptop-xray-test?label=download&sort=semver)](https://github.com/Rom1ko315/laptop-xray-test/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**A USB-stick tool for inspecting used laptops before resale or purchase.**
Run one file, let it "x-ray" the machine, walk the step-by-step tests, and save a
printable report with a QR code. No installation, works fully offline.

🇷🇺 **Русская версия этого файла:** [README.ru.md](README.ru.md)

> ⬇ **[Download the latest release (ZIP)](https://github.com/Rom1ko315/laptop-xray-test/releases/latest)**, unzip it onto a flash drive, and run `START.cmd`.

> Built by **Claude** (Anthropic) in response to a single prompt; the owner then
> made just two small edits. This English build and the bilingual packaging were
> produced by Claude as well.

---

## What it is

Laptop-xray-test is a tiny local web app wrapped around a PowerShell server. You
copy the folder onto a flash drive, run it on the laptop you want to check, and it:

1. **"X-rays" the hardware** — an animated board diagram lights up part by part
   (~6 seconds) while the tool reads the BIOS, CPU, memory, disks, battery,
   display, GPU, network and Windows licensing.
2. **Surfaces the "surprises"** that usually show up *after* a purchase — BIOS
   passwords, remote-lock agents, KMS activation, BitLocker, battery/SSD wear and
   more (full list below).
3. **Walks you through hands-on tests** — keyboard, screen, touchpad, sound,
   camera, Wi-Fi, USB ports, battery charge/discharge and a cooling stress test.
4. **Produces a report** — a printable A4 HTML "passport" for the buyer (with a
   QR code), a JSON with all raw data, and a one-line row in a batch CSV that
   opens in Excel.

It is meant for refurbishers, resellers and anyone buying a second-hand laptop
who wants an honest, repeatable condition check.

## What it detects automatically

- BIOS password set (Dell / HP / Lenovo, via vendor WMI)
- Active **Absolute / Computrace** (previous-owner remote tracking/lock)
- Windows activated via corporate **KMS** (will expire ~180 days off-network)
- **OEM Windows key embedded in BIOS** (OA3)
- **BitLocker** state on C:
- Devices with driver problems (Device Manager error codes)
- A **GPU with no driver** — identified by PCI vendor/device code
- **Battery wear** (design vs. full-charge capacity, cycle count)
- **SSD/HDD wear & power-on hours** (SMART — needs admin rights)
- Previous-owner **asset tag** left in the BIOS
- Panel maker (BOE, LG, AUO, Samsung…), free RAM slots, and more
- Whether **this exact laptop was inspected before** (matched by serial in the batch CSV)

## The step-by-step tests

| Step | What it checks |
|------|----------------|
| **Memory** | Runs TestMem5 (see note below), reads its log, reports errors automatically |
| **Keyboard** | Every physical key highlights on press; catches stuck keys; full-screen mode captures Win/Alt+Tab too |
| **Screen** | 11 full-screen fills; right-click to mark a defect — it lands on the report's screen map |
| **Touchpad** | Buttons and gestures tick off themselves (move, tap, scroll, pinch, drag…) |
| **Sound** | Left/right speakers separately + a 50 Hz→16 kHz sweep; microphone with live spectrogram and playback |
| **Camera** | Live preview; flags a black image (closed shutter / disabled) |
| **Wi-Fi** | Radio state, nearby networks (antenna health), link rate, live signal, router ping |
| **USB ports** | Plug a device into each port in turn — it shows up with the port number |
| **Battery** | Per-cell voltage, charge current, discharge under load, "do the percentages lie?" |
| **Cooling** | Full CPU load with a live frequency/temperature chart — detects thermal throttling |
| **Report** | Pick a cosmetic grade (A–D), then save the HTML / JSON / CSV |

## Download

- **➡ [Latest release (one-click ZIP)](https://github.com/Rom1ko315/laptop-xray-test/releases/latest)** — the easiest way; unzip onto a flash drive and run `START.cmd`.
- Or the green **Code → Download ZIP** button at the top of the repository.
- Or clone it: `git clone https://github.com/Rom1ko315/laptop-xray-test.git`

> The memory test needs **TestMem5**, which is downloaded separately — see
> [TestMem5 (memory test)](#testmem5-memory-test--one-extra-download) below.

## How to use

1. Copy the whole `laptop-xray-test` folder onto a flash drive.
2. On the laptop being checked, run **`START.cmd`** (or **`СТАРТ.cmd`** for Russian)
   and **accept the Windows administrator prompt**.
   - Without admin rights it still works, but cannot read disk SMART, TPM,
     Secure Boot or BIOS passwords.
3. A browser window (Edge app mode, or your default browser) opens. Pick a
   language, then follow the steps top to bottom. The last step, **Report**, has
   a **Save** button.

**Suggested order:** on the **Memory** step, start TestMem5 and — while it runs —
check the keyboard, screen and touchpad; the result is picked up automatically.
Run the **Cooling** test last, with the charger plugged in.

## Output

Reports are written to a `reports/` folder next to `START.cmd`, grouped by batch:

- `<Model> <S/N>.html` — the buyer's passport (A4 print, QR code)
- `<Model> <S/N>.json` — all raw data
- `batch.csv` — one row per laptop, opens directly in Excel (`;`-separated, UTF-8)

The `reports/` folder is git-ignored (it can contain serial numbers).

## TestMem5 (memory test) — one extra download

The Memory step uses **TestMem5**, which is **not bundled** here (it has no
redistribution license). Download it and drop the files into `tm5/`:

```
tm5/
├─ TM5.exe
└─ bin/
   ├─ MT0.dll
   └─ *.cfg
```

A common source is <https://github.com/CoolCmd/TestMem5>. See
[`tm5/README.md`](tm5/README.md) and [`THIRD-PARTY.md`](THIRD-PARTY.md). Every
other test works without it; the Memory step just shows a short reminder until
TM5 is present.

## Privacy & safety

- **Nothing is installed.** It runs from the folder and leaves no services behind.
- **No internet.** The server binds to `127.0.0.1` only; the app never phones home.
  (Windows' own "connected to the internet?" indicator is read locally for the
  Wi-Fi step — the tool itself makes no outbound requests.)
- The server **shuts itself down** about a minute after the window is closed.

## Requirements

- Windows 10 / 11 (x64 or ARM64)
- Windows PowerShell 5.1 (built in)
- A Chromium browser — Microsoft Edge (preinstalled) is used automatically; any
  default browser works too

## Languages

The UI ships in **English and Russian**. On launch you pick a language (remembered
for next time); each screen also has an **EN / RU** switch in the sidebar. The two
UI builds live side by side under `rentgen/web/en/` and `rentgen/web/ru/` and share
the language-independent assets in `rentgen/web/shared/`.

## Project structure

```
laptop-xray-test/
├─ START.cmd / СТАРТ.cmd      # launchers (identical; different window title)
├─ rentgen/
│  ├─ server.ps1              # tiny localhost HTTP server + report saving
│  ├─ collect.ps1            # background hardware collection (CIM/WMI/registry)
│  ├─ native.cs              # fast device list via SetupAPI
│  ├─ wifi.cs                # Wi-Fi state/scan via the WLAN API
│  └─ web/
│     ├─ index.html          # language picker
│     ├─ shared/             # pci-gpu.js · qr.js · style.css (language-independent)
│     ├─ en/                 # English UI
│     └─ ru/                 # Russian UI
├─ tm5/                       # drop TestMem5 here (not bundled)
├─ THIRD-PARTY.md
└─ LICENSE
```

## Disclaimer

Laptop-xray-test is a **diagnostic aid**, provided **"as is"** with **no warranty**
of any kind (see [`LICENSE`](LICENSE)). Its results are **informational only** and
are **not a guarantee** of a device's condition, authenticity, legal status or
fitness for any purpose. Always confirm important findings (a reported lock,
license, wear figure, etc.) by other means before buying, selling or paying for a
device — the authors accept **no liability** for decisions made from its output,
or for any data loss or damage.

The tool runs **read-only diagnostics** and does not modify the inspected system.
The one exception is the optional **Memory** step, which launches the third-party
**TestMem5** to deliberately stress the RAM. Run the tool only on hardware you own
or are authorized to inspect, and comply with the laws of your jurisdiction.
TestMem5 and the PCI ID data are third-party components under their own terms —
see [`THIRD-PARTY.md`](THIRD-PARTY.md).

## Credits & license

- Code: **MIT** (see [`LICENSE`](LICENSE)). Replace the copyright line with your
  own name if you wish.
- GPU names: a subset of [The PCI ID Repository](https://pci-ids.ucw.cz/)
  (GPL-2.0+ / BSD-3-Clause).
- Memory test: [TestMem5](https://github.com/CoolCmd/TestMem5) by Serj / CoolCmd
  (downloaded separately — not part of this repo).

See [`THIRD-PARTY.md`](THIRD-PARTY.md) for details.
