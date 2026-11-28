# jp-csv

**CSV ↔ JSON conversion that survives Japanese Excel — no more mojibake （文字化け).**

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
![Node](https://img.shields.io/badge/node-%3E%3D18-brightgreen)
![Dependencies](https://img.shields.io/badge/dependencies-0-brightgreen)

The classic Japanese-office data bug: a client sends a CSV saved from Excel on a Japanese Windows machine. It is **Shift_JIS with CRLF**. Your UTF-8 pipeline reads it as garbage — or worse, *almost* reads it, corrupting names and addresses silently. Going the other way is just as bad: your clean UTF-8 CSV opens in their Excel as mojibake because Excel assumes Shift_JIS unless it finds a BOM.

`jp-csv` handles both directions with the encodings Japanese Excel actually uses:

- **Reading:** auto-detects UTF-8 BOM, UTF-16 LE/BE BOM, plain UTF-8, and Shift_JIS (strict UTF-8 is tried first; if decoding fails, the file is treated as Shift_JIS).
- **Writing:** UTF-8 **with BOM** and CRLF by default (opens correctly in Excel), or true **Shift_JIS** output with `--sjis` for legacy systems.
- A real CSV parser: quoted fields, embedded commas, quotes and newlines.

## Quick start

```sh
# a Shift_JIS CSV from a Japanese client -> clean JSON
npx jp-csv to-json customers.csv > customers.json

# JSON -> a CSV Japanese Excel opens without mojibake (Shift_JIS + CRLF)
npx jp-csv to-csv customers.json --sjis --out for-excel.csv

# JSON -> UTF-8 CSV with BOM (modern Excel) — the default
npx jp-csv to-csv customers.json --out data.csv

# stdin works too
cat legacy.csv | npx jp-csv to-json -
```

Example — this Shift_JIS input:

```
名前,都市
田中,那覇市
```

becomes:

```json
[
  { "名前": "田中", "都市": "那覇市" }
]
```

## Options

### `to-json`

| Flag | Description |
|---|---|
| `--encoding <auto\|utf8\|sjis>` | Input encoding (default: `auto`) |
| `--infer-types` | Numeric / boolean-looking values become JSON numbers / booleans (default: everything stays a string) |
| `--delimiter <char>` | Field delimiter (default `,`; use `"\t"` for TSV) |
| `--out <file>` | Write to a file instead of stdout |

### `to-csv`

| Flag | Description |
|---|---|
| `--sjis` | Encode output as Shift_JIS (default: UTF-8) |
| `--no-bom` | Omit the UTF-8 BOM (BOM is on by default; ignored with `--sjis`) |
| `--lf` | LF line endings (default: CRLF) |
| `--strict` | Fail on characters Shift_JIS cannot represent (default: replace with `?`) |
| `--delimiter <char>` | Field delimiter (default `,`) |
| `--out <file>` | Write to a file instead of stdout |

Exit codes: `0` ok · `2` usage or conversion error.

Input JSON for `to-csv` is an array of objects (headers = union of keys, in first-appearance order) or an array of arrays (used as-is, no header synthesis).

## Library use

```js
import { parseCsv, serializeCsv, decodeBuffer, encodeSjis } from 'jp-csv/src/jp-csv.js';

const { text, encoding } = decodeBuffer(buffer);       // encoding: 'shift_jis' | 'utf-8' | ...
const rows = parseCsv(text);                            // [['名前','都市'], ['田中','那覇市']]
const sjisBytes = encodeSjis(serializeCsv(rows));       // Buffer Excel can open
```

## How the Shift_JIS encoder works

Node's built-in `TextDecoder` decodes Shift_JIS but nothing in the standard library *encodes* it. `jp-csv` builds its encode table at runtime by decoding every valid JIS X 0208 byte pair (and every JIS X 0201 halfwidth-katakana byte) once and recording which character each sequence produces. The encoder therefore only emits sequences that decode back to the same character — round-tripping is exact for every representable character.

## Known limitations

- Characters outside JIS X 0208 / X 0201 (emoji, some rare kanji variants, `〜` wave-dash distinctions) cannot be represented in Shift_JIS; they become `?` unless `--strict` is set. This is a property of Shift_JIS itself, not of this tool.
- Decoding follows the WHATWG encoding standard (the same mapping browsers use). A handful of vendor-extension characters differ between WHATWG and specific legacy codecs.
- Duplicate CSV headers: later columns overwrite earlier ones in `to-json` output.

## Roadmap

- v0.2 — `--columns` projection/rename for pipeline use
- v0.3 — streaming mode for very large files

## Contributing

Issues and pull requests are welcome. Please run `npm test` before submitting — the suite includes byte-level Shift_JIS round-trips.

## License

[MIT](LICENSE)
