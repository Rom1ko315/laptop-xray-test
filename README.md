<!-- Language: English first, Русский ниже -->
<a id="en"></a>

# Laptop-xray-test

**🇬🇧 English** · [🇷🇺 Русский](#ru)

**A USB-stick tool for inspecting used laptops before resale or purchase.**
Run one file, let it "x-ray" the machine, walk the step-by-step tests, and save a
printable report with a QR code. No installation, works fully offline.

> ⬇️ **Download (zip, no install) → [latest release »](https://github.com/Rom1ko315/laptop-xray-test/releases/latest)**
>
> Unzip it onto a flash drive and run `START.cmd`.

![Summary screen: hardware and auto-detected surprises](docs/screenshots/summary-en.png)

<p align="center"><img src="docs/screenshots/report-en.png" alt="A4 report sheet with a QR code" width="480"></p>

<sub>Screenshots are from a real run; serial numbers are replaced with demo values.</sub>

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

---

<a id="ru"></a>

# 🇷🇺 Русский

[🇬🇧 English](#en) · **🇷🇺 Русский**

**Laptop-xray-test (Рентген) — инструмент-флешка для проверки б/у ноутбуков перед
продажей или покупкой.** Запускаете один файл, программа «просвечивает» ноутбук,
вы проходите тесты по шагам и сохраняете печатный паспорт с QR-кодом. Ничего не
устанавливается, работает полностью без интернета.

> ⬇️ **Скачать (zip, без установки) → [последний релиз »](https://github.com/Rom1ko315/laptop-xray-test/releases/latest)**
>
> Распакуйте на флешку и запустите `СТАРТ.cmd`.

![Экран сводки: железо и найденные сюрпризы](docs/screenshots/summary-ru.png)

<p align="center"><img src="docs/screenshots/report-ru.png" alt="Паспорт ноутбука A4 с QR-кодом" width="480"></p>

<sub>Скриншоты сняты с настоящего запуска; серийные номера заменены демонстрационными.</sub>

> Проект сделан **Claude** (Anthropic) по одному промту; владелец затем внёс
> всего две небольшие правки. Английская сборка и двуязычная упаковка тоже
> сделаны Claude.

## Что это

Laptop-xray-test — это маленькое локальное веб-приложение поверх сервера на
PowerShell. Вы копируете папку на флешку, запускаете на проверяемом ноутбуке, и
программа:

1. **«Просвечивает» железо** — схема платы загорается по частям (~6 секунд),
   пока читаются BIOS, процессор, память, диски, батарея, экран, видеокарта,
   сеть и лицензия Windows.
2. **Показывает «сюрпризы»**, которые обычно всплывают уже *после* покупки —
   пароли BIOS, агенты удалённой блокировки, активация по KMS, BitLocker, износ
   батареи/SSD и другое (полный список ниже).
3. **Проводит по ручным тестам** — клавиатура, экран, тачпад, звук, камера,
   Wi-Fi, USB-порты, заряд/разряд батареи и тест охлаждения под нагрузкой.
4. **Готовит паспорт** — печатный HTML на A4 для покупателя (с QR-кодом), JSON
   со всеми сырыми данными и строку в таблице партии (CSV, открывается в Excel).

Предназначен для тех, кто восстанавливает и продаёт ноутбуки, и для всех, кто
покупает технику с рук и хочет честную, повторяемую проверку состояния.

## Что находит само

- Установленный пароль BIOS (Dell / HP / Lenovo, через WMI производителя)
- Активный **Absolute / Computrace** (слежение и удалённая блокировка от прежнего владельца)
- Windows, активированную по корпоративному **KMS** (слетит через ~180 дней вне сети компании)
- **Ключ OEM Windows, зашитый в BIOS** (OA3)
- Состояние **BitLocker** на диске C:
- Устройства с проблемами драйверов (коды ошибок диспетчера устройств)
- **Видеокарту без драйвера** — модель определяется по коду PCI
- **Износ батареи** (проектная ёмкость против текущей, число циклов)
- **Износ и наработку SSD/HDD** (SMART — нужны права администратора)
- **Метку прежнего владельца** (asset tag), оставшуюся в BIOS
- Производителя матрицы (BOE, LG, AUO, Samsung…), свободные слоты ОЗУ и прочее
- Проверялся ли **этот конкретный ноутбук раньше** (по серийному номеру в таблице партии)

## Тесты по шагам

| Шаг | Что проверяет |
|-----|---------------|
| **Память** | Запускает TestMem5 (см. ниже), читает его журнал, сам сообщает об ошибках |
| **Клавиатура** | Каждая физическая клавиша подсвечивается при нажатии; ловит залипшие; в полноэкранном режиме видит и Win/Alt+Tab |
| **Экран** | 11 заливок во весь экран; дефект отмечаете правой кнопкой — он попадает на схему в паспорте |
| **Тачпад** | Кнопки и жесты отмечаются сами (движение, тап, прокрутка, щипок, перетаскивание…) |
| **Звук** | Левый/правый динамик по отдельности + развёртка 50 Гц→16 кГц; микрофон со спектрограммой и записью |
| **Камера** | Живое изображение; замечает чёрную картинку (закрыта шторка / отключена) |
| **Wi-Fi** | Состояние радио, сети вокруг (антенны), скорость канала, сигнал вживую, пинг роутера |
| **USB-порты** | Втыкаете устройство по очереди в каждый порт — оно появляется с номером порта |
| **Батарея** | Напряжение на банку, ток заряда, разряд под нагрузкой, «врут ли проценты» |
| **Охлаждение** | Полная нагрузка на процессор с живым графиком частоты/температуры — ловит троттлинг |
| **Паспорт** | Ставите класс внешнего вида (A–D) и сохраняете HTML / JSON / CSV |

## Скачать

- **➡ [Последний релиз (ZIP в один клик)](https://github.com/Rom1ko315/laptop-xray-test/releases/latest)** — самый простой способ; распакуйте на флешку и запустите `СТАРТ.cmd`.
- Или зелёной кнопкой **Code → Download ZIP** вверху репозитория.
- Или клонируйте: `git clone https://github.com/Rom1ko315/laptop-xray-test.git`

> Тесту памяти нужен **TestMem5**, который скачивается отдельно — см.
> [TestMem5 (тест памяти)](#testmem5-тест-памяти--одна-отдельная-загрузка) ниже.

## Как пользоваться

1. Скопируйте всю папку `laptop-xray-test` на флешку.
2. На проверяемом ноутбуке запустите **`СТАРТ.cmd`** (или **`START.cmd`** для
   английского) и **согласитесь на запрос прав администратора Windows**.
   - Без прав администратора всё равно работает, но не читаются SMART дисков,
     TPM, Secure Boot и пароли BIOS.
3. Откроется окно браузера (Edge в режиме приложения или браузер по умолчанию).
   Выберите язык и идите по шагам сверху вниз. На последнем шаге, **Паспорт**,
   есть кнопка **Сохранить**.

**Порядок по совету:** на шаге **Память** запустите TestMem5 и, пока он работает,
проверяйте клавиатуру, экран и тачпад — результат подхватится сам. Тест
**Охлаждения** делайте последним и с подключённой зарядкой.

## Что сохраняется

Отчёты пишутся в папку `reports/` рядом с `START.cmd`, по партиям:

- `<Модель> <S/N>.html` — паспорт для покупателя (печать на A4, QR-код)
- `<Модель> <S/N>.json` — все сырые данные
- `batch.csv` — по строке на ноутбук, сразу открывается в Excel (разделитель `;`, UTF-8)

Папка `reports/` исключена из git (в ней могут быть серийные номера).

## TestMem5 (тест памяти) — одна отдельная загрузка

Шаг «Память» использует **TestMem5**, который здесь **не входит в комплект** (у
него нет лицензии на распространение). Скачайте его и положите файлы в `tm5/`:

```
tm5/
├─ TM5.exe
└─ bin/
   ├─ MT0.dll
   └─ *.cfg
```

Частый источник — <https://github.com/CoolCmd/TestMem5>. См.
[`tm5/README.md`](tm5/README.md) и [`THIRD-PARTY.md`](THIRD-PARTY.md). Все
остальные тесты работают и без него; пока TM5 нет, шаг «Память» просто
показывает короткое напоминание.

## Приватность и безопасность

- **Ничего не устанавливается.** Работает из папки, служб после себя не оставляет.
- **Без интернета.** Сервер слушает только `127.0.0.1`; приложение никуда не
  «звонит». (Индикатор Windows «есть ли интернет?» читается локально для шага
  Wi-Fi — сама программа наружу не ходит.)
- Сервер **выключается сам** примерно через минуту после закрытия окна.

## Требования

- Windows 10 / 11 (x64 или ARM64)
- Windows PowerShell 5.1 (встроен)
- Браузер на Chromium — автоматически используется Microsoft Edge
  (предустановлен); подойдёт и любой браузер по умолчанию

## Языки

Интерфейс есть на **русском и английском**. При запуске выбираете язык (он
запоминается); на каждом экране в боковой панели есть переключатель **EN / RU**.
Две сборки интерфейса лежат рядом в `rentgen/web/ru/` и `rentgen/web/en/` и
используют общие, не зависящие от языка файлы из `rentgen/web/shared/`.

## Структура проекта

```
laptop-xray-test/
├─ START.cmd / СТАРТ.cmd      # запускатели (одинаковые; разный заголовок окна)
├─ rentgen/
│  ├─ server.ps1              # крошечный локальный HTTP-сервер + сохранение отчётов
│  ├─ collect.ps1            # фоновый сбор сведений о железе (CIM/WMI/реестр)
│  ├─ native.cs              # быстрый список устройств через SetupAPI
│  ├─ wifi.cs                # состояние/скан Wi-Fi через WLAN API
│  └─ web/
│     ├─ index.html          # выбор языка
│     ├─ shared/             # pci-gpu.js · qr.js · style.css (не зависят от языка)
│     ├─ en/                 # английский интерфейс
│     └─ ru/                 # русский интерфейс
├─ tm5/                       # сюда кладётся TestMem5 (не входит в комплект)
├─ THIRD-PARTY.md
└─ LICENSE
```

## Отказ от ответственности

Laptop-xray-test — это **вспомогательный диагностический инструмент**,
предоставляемый **«как есть»**, **без каких-либо гарантий** (см. [`LICENSE`](LICENSE)).
Его результаты носят **только информационный характер** и **не являются гарантией**
состояния устройства, его подлинности, юридического статуса или пригодности для
каких-либо целей. Важные находки (сообщённую блокировку, лицензию, износ и т. п.)
всегда перепроверяйте другими способами перед покупкой, продажей или оплатой —
авторы **не несут ответственности** за решения, принятые на основе его вывода, а
также за любую потерю данных или ущерб.

Инструмент выполняет **диагностику только на чтение** и не изменяет проверяемую
систему. Единственное исключение — необязательный шаг **«Память»**, который
запускает сторонний **TestMem5**, намеренно нагружающий ОЗУ. Используйте программу
только на оборудовании, которым владеете или которое уполномочены проверять, и
соблюдайте законы своей юрисдикции. TestMem5 и данные PCI ID — сторонние
компоненты на своих условиях, см. [`THIRD-PARTY.md`](THIRD-PARTY.md).

## Авторство и лицензия

- Код: **MIT** (см. [`LICENSE`](LICENSE)). Можете заменить строку копирайта на
  своё имя.
- Названия видеокарт: выборка из [The PCI ID Repository](https://pci-ids.ucw.cz/)
  (GPL-2.0+ / BSD-3-Clause).
- Тест памяти: [TestMem5](https://github.com/CoolCmd/TestMem5) авторства Serj /
  CoolCmd (скачивается отдельно — в репозиторий не входит).

Подробности — в [`THIRD-PARTY.md`](THIRD-PARTY.md).
