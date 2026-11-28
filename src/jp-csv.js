// CSV <-> JSON conversion tuned for Japanese Excel files:
// Shift_JIS decoding/encoding, UTF-8 BOM, CRLF — zero dependencies.
//
// Shift_JIS *encoding* is done with a reverse map built at runtime from
// Node's built-in WHATWG TextDecoder('shift_jis'): every valid byte pair
// is decoded once and the resulting character is mapped back to its
// bytes. That guarantees the encoder only emits sequences the decoder
// (and Excel) read back as the same character.

/** Parse CSV text into an array of rows (each row: array of strings). */
export function parseCsv(text, { delimiter = ',' } = {}) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  let fieldStarted = false;
  const pushField = () => {
    row.push(field);
    field = '';
    fieldStarted = false;
  };
  const pushRow = () => {
    pushField();
    rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
    } else if (c === '"' && !fieldStarted) {
      inQuotes = true;
      fieldStarted = true;
    } else if (c === delimiter) {
      pushField();
    } else if (c === '\r') {
      if (text[i + 1] === '\n') i++;
      pushRow();
    } else if (c === '\n') {
      pushRow();
    } else {
      field += c;
      fieldStarted = true;
    }
  }
  if (inQuotes) throw new SyntaxError('unterminated quoted field in CSV input');
  if (fieldStarted || field !== '' || row.length > 0) pushRow();
  return rows;
}

function needsQuoting(s, delimiter) {
  return (
    s.includes('"') ||
    s.includes('\r') ||
    s.includes('\n') ||
    s.includes(delimiter) ||
    s !== s.trim()
  );
}

/** Serialize rows (array of arrays) to CSV text. Values are stringified; null/undefined become ''. */
export function serializeCsv(rows, { delimiter = ',', lineEnding = '\r\n' } = {}) {
  const lines = rows.map((row) =>
    row
      .map((value) => {
        const s = value === null || value === undefined ? '' : String(value);
        return needsQuoting(s, delimiter) ? `"${s.replaceAll('"', '""')}"` : s;
      })
      .join(delimiter),
  );
  return lines.length ? lines.join(lineEnding) + lineEnding : '';
}

// ---------------------------------------------------------------- encodings

export function decodeBuffer(buf, encoding = 'auto') {
  if (encoding === 'auto') {
    if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
      return { text: new TextDecoder('utf-8').decode(buf.subarray(3)), encoding: 'utf-8' };
    }
    if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
      return { text: new TextDecoder('utf-16le').decode(buf), encoding: 'utf-16le' };
    }
    if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
      return { text: new TextDecoder('utf-16be').decode(buf), encoding: 'utf-16be' };
    }
    try {
      return { text: new TextDecoder('utf-8', { fatal: true }).decode(buf), encoding: 'utf-8' };
    } catch {
      return { text: new TextDecoder('shift_jis').decode(buf), encoding: 'shift_jis' };
    }
  }
  const label = encoding === 'sjis' ? 'shift_jis' : encoding;
  return { text: new TextDecoder(label).decode(buf), encoding: label };
}

let sjisMap = null;

function buildSjisMap() {
  const dec = new TextDecoder('shift_jis');
  const map = new Map();
  const pair = new Uint8Array(2);
  // Two-byte JIS X 0208 sequences.
  for (let lead = 0x81; lead <= 0xfc; lead++) {
    if (lead > 0x9f && lead < 0xe0) continue;
    for (let trail = 0x40; trail <= 0xfc; trail++) {
      if (trail === 0x7f) continue;
      pair[0] = lead;
      pair[1] = trail;
      const s = dec.decode(pair);
      if (s.length === 1 && s !== '�' && !map.has(s)) map.set(s, [lead, trail]);
    }
  }
  // Single-byte halfwidth katakana (JIS X 0201).
  for (let b = 0xa1; b <= 0xdf; b++) {
    const s = dec.decode(new Uint8Array([b]));
    if (s.length === 1 && s !== '�' && !map.has(s)) map.set(s, [b]);
  }
  return map;
}

/**
 * Encode a string to Shift_JIS bytes.
 * Characters with no Shift_JIS representation become '?' (0x3F),
 * or throw when { strict: true }.
 */
export function encodeSjis(text, { strict = false } = {}) {
  if (!sjisMap) sjisMap = buildSjisMap();
  const bytes = [];
  for (const ch of text) {
    const code = ch.codePointAt(0);
    if (code < 0x80) {
      bytes.push(code);
    } else if (ch === '¥') {
      bytes.push(0x5c); // yen sign shares the 0x5C slot in Shift_JIS
    } else if (ch === '‾') {
      bytes.push(0x7e);
    } else {
      const seq = sjisMap.get(ch);
      if (seq) {
        bytes.push(...seq);
      } else if (strict) {
        throw new RangeError(`character not representable in Shift_JIS: ${JSON.stringify(ch)} (U+${code.toString(16).toUpperCase()})`);
      } else {
        bytes.push(0x3f);
      }
    }
  }
  return Buffer.from(bytes);
}

/** Encode CSV text for output: Shift_JIS bytes, or UTF-8 with optional BOM. */
export function encodeOutput(text, { encoding = 'utf-8', bom = true, strict = false } = {}) {
  if (encoding === 'shift_jis' || encoding === 'sjis') {
    return encodeSjis(text, { strict });
  }
  const body = Buffer.from(text, 'utf8');
  return bom ? Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), body]) : body;
}

// ---------------------------------------------------------------- row shaping

/** Rows (first row = headers) -> array of objects. All values stay strings unless inferTypes. */
export function rowsToObjects(rows, { inferTypes = false } = {}) {
  if (rows.length === 0) return [];
  const headers = rows[0];
  return rows.slice(1).map((row) => {
    const obj = {};
    headers.forEach((h, i) => {
      const raw = row[i] ?? '';
      obj[h] = inferTypes ? inferValue(raw) : raw;
    });
    return obj;
  });
}

function inferValue(s) {
  if (/^-?\d+$/.test(s)) return Number.parseInt(s, 10);
  if (/^-?\d+\.\d+$/.test(s)) return Number.parseFloat(s);
  if (s === 'true') return true;
  if (s === 'false') return false;
  return s;
}

/** Array of objects (or arrays) -> rows with a header row. Object keys: union, first-appearance order. */
export function objectsToRows(data) {
  if (!Array.isArray(data)) throw new TypeError('JSON input must be an array');
  if (data.length === 0) return [];
  if (Array.isArray(data[0])) return data.map((r) => [...r]);
  const headers = [];
  for (const obj of data) {
    for (const key of Object.keys(obj)) {
      if (!headers.includes(key)) headers.push(key);
    }
  }
  return [headers, ...data.map((obj) => headers.map((h) => obj[h] ?? ''))];
}
