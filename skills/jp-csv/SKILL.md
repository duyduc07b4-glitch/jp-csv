---
name: jp-csv
description: Convert between CSV and JSON without mojibake on Japanese data — reads Shift_JIS, UTF-8 (with or without BOM) and UTF-16 input with automatic detection, and writes UTF-8 with BOM and CRLF for modern Excel or true Shift_JIS for legacy systems. Use when a CSV comes from or goes to a Japanese Excel user, or when an encoding-unsafe pipeline keeps corrupting Japanese names and addresses. Never use it on files whose bytes must pass through unconverted, or for CSV dialects beyond a single configurable delimiter.
---

# jp-csv

`jp-csv` is **CSV ↔ JSON conversion that survives
Japanese Excel** — no more mojibake （文字化け). The
classic Japanese-office data bug: a client sends a
CSV saved from Excel on a Japanese Windows machine.
It is **Shift_JIS with CRLF**, and a UTF-8 pipeline
reads it as garbage — or worse, *almost* reads it,
corrupting names and addresses silently. Going the
other way is just as bad: a clean UTF-8 CSV opens
in their Excel as mojibake because Excel assumes
Shift_JIS unless it finds a BOM. This tool handles
both directions with the encodings Japanese Excel
actually uses.

Requires Node.js ≥ 18. Zero dependencies, fully
offline. Not on npm — run it in place from a clone of
the repository (the `npx jp-csv` form in the
README only works once the package is published;
from a clone use the `node src/cli.js` form below).

- **Reading:** auto-detects UTF-8 BOM, UTF-16 LE/BE
  BOM, plain UTF-8, and Shift_JIS (strict UTF-8 is
  tried first; if decoding fails, the file is
  treated as Shift_JIS).
- **Writing:** UTF-8 **with BOM** and CRLF by
  default (opens correctly in Excel), or true
  **Shift_JIS** output with `--sjis` for legacy
  systems.
- A real CSV parser: quoted fields, embedded
  commas, quotes and newlines.

## When to use

- Converting a Shift_JIS CSV from a Japanese client
  into clean JSON for a UTF-8 pipeline (`to-json`).
- Producing a CSV a Japanese Excel user can open
  without mojibake — Shift_JIS with `--sjis`, or
  BOM'd UTF-8 by default (`to-csv`).
- Reading CSV from stdin in a pipe (`to-json -`).
- Byte-exact Shift_JIS round-trips in scripts, via
  the CLI or the library.

## When NOT to use

- Files whose bytes must pass through unconverted —
  every conversion re-encodes, and characters
  Shift_JIS cannot represent become `?` on `--sjis`
  output unless `--strict` turns that into an error.
- CSV dialects beyond a single configurable
  delimiter — no fixed-width, no multi-character
  delimiters, no dialect sniffing.

## Commands

Run from the repository clone:

```bash
node src/cli.js to-json customers.csv > customers.json        # Shift_JIS CSV → clean JSON
node src/cli.js to-csv customers.json --sjis --out for-excel.csv
node src/cli.js to-csv customers.json --out data.csv          # UTF-8 with BOM (default)
cat legacy.csv | node src/cli.js to-json -                    # stdin works too
node src/cli.js --help
node src/cli.js --version                                     # prints 0.1.0
```

A Shift_JIS input like this:

```
名前,都市
山田,千代田区
```

becomes:

```json
[
  { "名前": "山田", "都市": "千代田区" }
]
```

### `to-json` options

| Flag | Description |
| --- | --- |
| `--encoding <auto\|utf8\|sjis>` | Input encoding (default `auto`) |
| `--infer-types` | Numeric / boolean-looking values become JSON numbers / booleans (default — everything stays a string) |
| `--delimiter <char>` | Field delimiter (default `,`; use `"\t"` for TSV) |
| `--out <file>` | Write to a file instead of stdout |

### `to-csv` options

| Flag | Description |
| --- | --- |
| `--sjis` | Encode output as Shift_JIS (default — UTF-8) |
| `--no-bom` | Omit the UTF-8 BOM (BOM is on by default; ignored with `--sjis`) |
| `--lf` | LF line endings (default — CRLF) |
| `--strict` | Fail on characters Shift_JIS cannot represent (default — replace with `?`) |
| `--delimiter <char>` | Field delimiter (default `,`) |
| `--out <file>` | Write to a file instead of stdout |

Exit codes, verified below: `0` ok; `2` usage or
conversion error. There is no exit code 1.

Input JSON for `to-csv` is an array of objects
(headers = union of keys, in first-appearance
order) or an array of arrays (used as-is, no header
synthesis).

## Verified behavior (smoke-tested 30/11/2026, fictional data)

All names and places below are invented test data.

- A fictional UTF-8 CSV (`名前,都市` / `山田,千代田区`
  / `佐藤,中央区`) converted with `to-json` to a
  JSON array of two objects with string values,
  exit 0; the same file through stdin (`-`) gave
  identical output.
- With a numeric column added, plain `to-json`
  kept `"個数": "3"` a string, while `--infer-types`
  produced `"個数": 3` as a JSON number.
- `to-csv` on that JSON wrote a file starting with
  the UTF-8 BOM bytes `EF BB BF` and CRLF line
  endings (checked byte by byte); `--lf --no-bom`
  removed both.
- `to-csv --sjis` wrote real Shift_JIS bytes, and
  feeding that file back into `to-json` reproduced
  the original JSON exactly — a full round trip.
- An emoji in the data became `?` in `--sjis`
  output by default, and made the command fail
  with exit 2 under `--strict`.
- A tab-delimited file converted correctly with
  `--delimiter "\t"`.
- A nonexistent input file and an unknown
  subcommand both exited 2 with a one-line error.
- Library calls verified: `parseCsv` returned the
  row arrays, `decodeBuffer` on the Shift_JIS file
  reported `shift_jis` and the correct text, and
  `encodeSjis(serializeCsv(rows))` produced bytes
  that decode back to the same rows.

## Library use

```js
import { parseCsv, serializeCsv, decodeBuffer, encodeSjis } from './src/jp-csv.js';

const { text, encoding } = decodeBuffer(buffer);       // encoding: 'shift_jis' | 'utf-8' | ...
const rows = parseCsv(text);                            // [['名前','都市'], ['山田','千代田区']]
const sjisBytes = encodeSjis(serializeCsv(rows));       // Buffer Excel can open
```

`rowsToObjects` / `objectsToRows` convert between
row arrays and objects, and `encodeOutput` applies
the encoding/BOM choices in one call.

How the Shift_JIS encoder works: Node's built-in
`TextDecoder` decodes Shift_JIS but nothing in the
standard library *encodes* it. `jp-csv` builds its
encode table at runtime by decoding every valid
JIS X 0208 byte pair (and every JIS X 0201
halfwidth-katakana byte) once and recording which
character each sequence produces — so the encoder
only emits sequences that decode back to the same
character, and round-tripping is exact for every
representable character.

## Limitations

Honest list (from the README, confirmed in testing):

- Characters outside JIS X 0208 / X 0201 (emoji,
  some rare kanji variants, `〜` wave-dash
  distinctions) cannot be represented in Shift_JIS;
  they become `?` unless `--strict` is set. This is
  a property of Shift_JIS itself, not of this tool.
- Decoding follows the WHATWG encoding standard
  (the same mapping browsers use); a handful of
  vendor-extension characters differ between WHATWG
  and specific legacy codecs.
- Duplicate CSV headers — later columns overwrite
  earlier ones in `to-json` output.
