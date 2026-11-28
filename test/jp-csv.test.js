import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseCsv,
  serializeCsv,
  decodeBuffer,
  encodeSjis,
  encodeOutput,
  rowsToObjects,
  objectsToRows,
} from '../src/jp-csv.js';

test('parseCsv: plain rows, CRLF and LF', () => {
  assert.deepEqual(parseCsv('a,b\r\n1,2\r\n'), [['a', 'b'], ['1', '2']]);
  assert.deepEqual(parseCsv('a,b\n1,2\n'), [['a', 'b'], ['1', '2']]);
  assert.deepEqual(parseCsv(''), []);
});

test('parseCsv: quoted fields with commas, quotes and newlines', () => {
  const rows = parseCsv('name,note\r\n"Tanaka, Taro","said ""hi""\r\nthen left"\r\n');
  assert.deepEqual(rows, [['name', 'note'], ['Tanaka, Taro', 'said "hi"\r\nthen left']]);
});

test('parseCsv: strips a UTF-8 BOM character and rejects unterminated quotes', () => {
  assert.deepEqual(parseCsv('﻿a,b'), [['a', 'b']]);
  assert.throws(() => parseCsv('"abc'), SyntaxError);
});

test('serializeCsv: quotes only when needed, CRLF by default', () => {
  const text = serializeCsv([['a', 'b'], ['x,y', 'say "hi"'], ['plain', '']]);
  assert.equal(text, 'a,b\r\n"x,y","say ""hi"""\r\nplain,\r\n');
  assert.equal(serializeCsv([['a']], { lineEnding: '\n' }), 'a\n');
  assert.equal(serializeCsv([]), '');
});

test('CSV round-trip: serialize then parse returns the same rows', () => {
  const rows = [['名前', '住所'], ['田中太郎', '那覇市国場 700-5'], ['a,b', '改行\nあり']];
  assert.deepEqual(parseCsv(serializeCsv(rows)), rows);
});

test('decodeBuffer: detects Shift_JIS when UTF-8 decoding fails', () => {
  const sjisBytes = encodeSjis('名前,住所\r\n田中,那覇市\r\n');
  const { text, encoding } = decodeBuffer(sjisBytes);
  assert.equal(encoding, 'shift_jis');
  assert.equal(text, '名前,住所\r\n田中,那覇市\r\n');
});

test('decodeBuffer: UTF-8 BOM and plain UTF-8', () => {
  const withBom = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('a,b', 'utf8')]);
  assert.deepEqual(decodeBuffer(withBom), { text: 'a,b', encoding: 'utf-8' });
  assert.equal(decodeBuffer(Buffer.from('日本語', 'utf8')).encoding, 'utf-8');
  assert.equal(decodeBuffer(encodeSjis('日本'), 'sjis').text, '日本');
});

test('encodeSjis: kanji, kana, fullwidth chars round-trip through the decoder', () => {
  const original = '日本語テスト、東京。ＡＢＣ１２３・ー～';
  const decoded = new TextDecoder('shift_jis').decode(encodeSjis(original));
  assert.equal(decoded, original);
});

test('encodeSjis: known byte sequences', () => {
  assert.deepEqual([...encodeSjis('日本')], [0x93, 0xfa, 0x96, 0x7b]);
  assert.deepEqual([...encodeSjis('A')], [0x41]);
});

test('encodeSjis: unrepresentable characters become ? or throw in strict mode', () => {
  assert.deepEqual([...encodeSjis('😀')], [0x3f]);
  assert.throws(() => encodeSjis('😀', { strict: true }), RangeError);
});

test('encodeOutput: UTF-8 BOM handling and Shift_JIS passthrough', () => {
  const withBom = encodeOutput('a,b');
  assert.deepEqual([...withBom.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
  assert.equal(encodeOutput('a,b', { bom: false }).toString('utf8'), 'a,b');
  assert.deepEqual([...encodeOutput('日', { encoding: 'sjis' })], [0x93, 0xfa]);
});

test('rowsToObjects / objectsToRows with header union and type inference', () => {
  const rows = [['id', 'name'], ['1', '田中'], ['2', 'Smith']];
  assert.deepEqual(rowsToObjects(rows), [{ id: '1', name: '田中' }, { id: '2', name: 'Smith' }]);
  assert.deepEqual(rowsToObjects(rows, { inferTypes: true })[0], { id: 1, name: '田中' });
  const back = objectsToRows([{ a: 1, b: 2 }, { a: 3, c: 4 }]);
  assert.deepEqual(back, [['a', 'b', 'c'], [1, 2, ''], [3, '', 4]]);
  assert.deepEqual(objectsToRows([]), []);
});
