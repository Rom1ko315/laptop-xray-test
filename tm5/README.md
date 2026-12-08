# Put TestMem5 here

The **Memory** step of Laptop-xray-test runs [TestMem5](https://github.com/CoolCmd/TestMem5)
(a.k.a. TM5), a small third-party RAM stability tester.

TestMem5 is **not bundled** with this project: it ships without a license file
and states no redistribution terms, so it cannot be shipped inside this repo.

## How to enable the memory test

1. Download TestMem5, e.g. from https://github.com/CoolCmd/TestMem5/releases
2. Extract it and place the files like this:

   ```
   tm5/
   ├─ TM5.exe
   └─ bin/
      ├─ MT0.dll
      └─ *.cfg        (one or more preset configs, e.g. MT.cfg)
   ```

3. Launch `START.cmd` (or `СТАРТ.cmd`). The Memory step will now offer the
   presets it finds in `tm5/bin` and can start/stop the test for you.

Everything else in Laptop-xray-test works without TestMem5 — only the Memory
step needs it. Until TM5 is present, that step just shows a short reminder.

> Note: `tm5/TM5.exe`, `tm5/bin/MT0.dll` and `tm5/bin/*.cfg` are listed in
> `.gitignore`, so your downloaded copy is never committed.
