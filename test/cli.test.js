import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodeSjis } from '../src/jp-csv.js';

const CLI = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'cli.js');

function tmpFile(name, content) {
  const dir = mkdtempSync(join(tmpdir(), 'jp-csv-'));
  const path = join(dir, name);
  writeFileSync(path, content);
  return path;
}

test('CLI to-json converts a Shift_JIS CSV without mojibake', () => {
  const csvPath = tmpFile('in.csv', encodeSjis('名前,都市\r\n田中,那覇市\r\n'));
  const out = execFileSync('node', [CLI, 'to-json', csvPath], { encoding: 'utf8' });
  assert.deepEqual(JSON.parse(out), [{ '名前': '田中', '都市': '那覇市' }]);
});

test('CLI to-csv --sjis writes bytes Japanese Excel can open', () => {
  const jsonPath = tmpFile('in.json', JSON.stringify([{ '名前': '田中', '都市': '那覇市' }]));
  const outPath = join(mkdtempSync(join(tmpdir(), 'jp-csv-')), 'out.csv');
  execFileSync('node', [CLI, 'to-csv', '--sjis', '--out', outPath, jsonPath]);
  const bytes = readFileSync(outPath);
  const text = new TextDecoder('shift_jis').decode(bytes);
  assert.equal(text, '名前,都市\r\n田中,那覇市\r\n');
});

test('CLI to-csv default output is UTF-8 with BOM and CRLF', () => {
  const jsonPath = tmpFile('in.json', JSON.stringify([{ a: 'x,y' }]));
  const out = spawnSync('node', [CLI, 'to-csv', jsonPath], {});
  assert.equal(out.status, 0);
  assert.deepEqual([...out.stdout.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
  assert.equal(out.stdout.toString('utf8'), '﻿a\r\n"x,y"\r\n');
});

test('CLI reads stdin and errors cleanly on bad input', () => {
  const out = execFileSync('node', [CLI, 'to-json', '-'], { encoding: 'utf8', input: 'a,b\n1,2\n' });
  assert.deepEqual(JSON.parse(out), [{ a: '1', b: '2' }]);
  const res = spawnSync('node', [CLI, 'to-csv', '-'], { input: 'not json', encoding: 'utf8' });
  assert.equal(res.status, 2);
});
