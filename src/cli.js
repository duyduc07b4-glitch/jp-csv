#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';
import {
  parseCsv,
  serializeCsv,
  decodeBuffer,
  encodeOutput,
  rowsToObjects,
  objectsToRows,
} from './jp-csv.js';

const VERSION = '0.1.0';

const HELP = `jp-csv ${VERSION} — CSV <-> JSON conversion that survives Japanese Excel.

Usage:
  jp-csv to-json [options] <file.csv | ->
  jp-csv to-csv  [options] <file.json | ->

Input is read as bytes. Encoding is auto-detected (UTF-8 BOM, UTF-16 BOM,
strict UTF-8, else Shift_JIS) unless --encoding says otherwise — so a
Shift_JIS CSV saved by Japanese Excel converts without mojibake.

to-json options:
  --encoding <auto|utf8|sjis>  Input encoding (default: auto)
  --infer-types                Numbers and booleans become JSON types
  --delimiter <char>           Field delimiter (default: , ; use "\\t" for tab)

to-csv options (defaults are the Japanese-Excel-friendly ones):
  --sjis                       Output Shift_JIS instead of UTF-8
  --no-bom                     No UTF-8 BOM (BOM is on by default for UTF-8)
  --lf                         LF line endings (default: CRLF)
  --strict                     Fail on characters Shift_JIS cannot represent
                               (default: replace them with ?)
  --delimiter <char>           Field delimiter (default: ,)

Common:
  --out <file>                 Write to a file instead of stdout
  -h, --help                   Show this help
  -v, --version                Show version

Exit codes: 0 = ok, 2 = usage or conversion error.

Examples:
  jp-csv to-json customers.csv > customers.json
  jp-csv to-csv customers.json --sjis --out for-excel.csv
`;

function fail(msg) {
  process.stderr.write(`error: ${msg}\n`);
  return 2;
}

function parseFlags(args) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--encoding') flags.encoding = args[++i];
    else if (a === '--out') flags.out = args[++i];
    else if (a === '--delimiter') {
      const v = args[++i];
      flags.delimiter = v === '\\t' ? '\t' : v;
    }
    else if (a === '--infer-types') flags.inferTypes = true;
    else if (a === '--sjis') flags.sjis = true;
    else if (a === '--no-bom') flags.bom = false;
    else if (a === '--lf') flags.lf = true;
    else if (a === '--strict') flags.strict = true;
    else if (a.startsWith('--')) return { error: `unknown option: ${a}` };
    else positional.push(a);
  }
  return { flags, positional };
}

function main(argv) {
  const args = argv.slice(2);
  if (args.length === 0 || args.includes('-h') || args.includes('--help')) {
    process.stdout.write(HELP);
    return args.length === 0 ? 2 : 0;
  }
  if (args.includes('-v') || args.includes('--version')) {
    process.stdout.write(`${VERSION}\n`);
    return 0;
  }
  const command = args[0];
  if (command !== 'to-json' && command !== 'to-csv') {
    return fail(`unknown command: ${command} (want to-json or to-csv)`);
  }
  const { flags, positional, error } = parseFlags(args.slice(1));
  if (error) return fail(error);
  if (positional.length !== 1) return fail('expected exactly one input file (or - for stdin)');
  const inputName = positional[0];

  let input;
  try {
    input = inputName === '-' ? readFileSync(0) : readFileSync(inputName);
  } catch (err) {
    return fail(`cannot read ${inputName}: ${err.message}`);
  }

  try {
    if (command === 'to-json') {
      const { text } = decodeBuffer(input, flags.encoding ?? 'auto');
      const rows = parseCsv(text, { delimiter: flags.delimiter ?? ',' });
      const objects = rowsToObjects(rows, { inferTypes: Boolean(flags.inferTypes) });
      const out = `${JSON.stringify(objects, null, 2)}\n`;
      if (flags.out) writeFileSync(flags.out, out, 'utf8');
      else process.stdout.write(out);
      return 0;
    }
    // to-csv
    const data = JSON.parse(input.toString('utf8'));
    const rows = objectsToRows(data);
    const text = serializeCsv(rows, {
      delimiter: flags.delimiter ?? ',',
      lineEnding: flags.lf ? '\n' : '\r\n',
    });
    const bytes = encodeOutput(text, {
      encoding: flags.sjis ? 'shift_jis' : 'utf-8',
      bom: flags.bom !== false,
      strict: Boolean(flags.strict),
    });
    if (flags.out) writeFileSync(flags.out, bytes);
    else process.stdout.write(bytes);
    return 0;
  } catch (err) {
    return fail(err.message);
  }
}

process.exit(main(process.argv));
