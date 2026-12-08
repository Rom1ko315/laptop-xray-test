# Third-party components

Laptop-xray-test is MIT-licensed (see `LICENSE`). It relies on two external
pieces of work that are **not** covered by that license.

## 1. The PCI ID Repository (bundled)

`rentgen/web/shared/pci-gpu.js` contains a **subset** (Intel / NVIDIA / AMD
display adapters only) of *The PCI ID Repository*, used to name a GPU by its
PCI vendor/device code even when no driver is installed.

- Source: https://pci-ids.ucw.cz/
- The repository is distributed under the **GNU GPL v2+ or the 3-clause BSD**
  license (dual-licensed). The data subset here is redistributed on those terms.
- Snapshot version: `2026.11.13` (see the header of `pci-gpu.js`).

## 2. TestMem5 / TM5 (NOT bundled)

The memory test step launches **TestMem5** (a small third-party RAM tester,
originally by "Serj", later maintained by CoolCmd). TestMem5 ships without a
license file and states no redistribution terms, so its binaries and config
files are **deliberately not included** in this repository.

To enable the memory test, download TestMem5 yourself and drop the files in:

```
tm5/
├─ TM5.exe
└─ bin/
   ├─ MT0.dll
   └─ *.cfg        (one or more preset configs)
```

A commonly used source: https://github.com/CoolCmd/TestMem5 (see its Releases).
Place the extracted `TM5.exe`, `bin/MT0.dll` and the preset `*.cfg` files as
shown above. Until then, the **Memory** step shows a short "TestMem5 not found"
message and every other test still works.

The well-known `@anta777` configs (Extreme, Heavy, etc.) are community presets
authored by their respective authors; redistribute them on their own terms.
