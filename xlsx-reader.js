(function () {
  const decoder = new TextDecoder('utf-8');
  const localName = node => String(node?.localName || node?.nodeName || '').split(':').pop();
  const descendants = (node, name) => [...node.getElementsByTagName('*')].filter(item => localName(item) === name);

  function findEndOfCentralDirectory(bytes) {
    for (let offset = bytes.length - 22; offset >= Math.max(0, bytes.length - 65557); offset--) {
      if (bytes[offset] === 0x50 && bytes[offset + 1] === 0x4b && bytes[offset + 2] === 0x05 && bytes[offset + 3] === 0x06) return offset;
    }
    throw new Error('Excelファイルの構造を確認できません。');
  }

  async function unzip(buffer) {
    const bytes = new Uint8Array(buffer);
    const view = new DataView(buffer);
    const eocd = findEndOfCentralDirectory(bytes);
    const entryCount = view.getUint16(eocd + 10, true);
    let offset = view.getUint32(eocd + 16, true);
    const files = new Map();
    for (let index = 0; index < entryCount; index++) {
      if (view.getUint32(offset, true) !== 0x02014b50) throw new Error('Excel内部のZIP情報が壊れています。');
      const method = view.getUint16(offset + 10, true);
      const compressedSize = view.getUint32(offset + 20, true);
      const nameLength = view.getUint16(offset + 28, true);
      const extraLength = view.getUint16(offset + 30, true);
      const commentLength = view.getUint16(offset + 32, true);
      const localOffset = view.getUint32(offset + 42, true);
      const name = decoder.decode(bytes.slice(offset + 46, offset + 46 + nameLength));
      if (!name.endsWith('/')) {
        const localNameLength = view.getUint16(localOffset + 26, true);
        const localExtraLength = view.getUint16(localOffset + 28, true);
        const start = localOffset + 30 + localNameLength + localExtraLength;
        const compressed = bytes.slice(start, start + compressedSize);
        let data;
        if (method === 0) data = compressed;
        else if (method === 8 && 'DecompressionStream' in window) {
          const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
          data = new Uint8Array(await new Response(stream).arrayBuffer());
        } else throw new Error('このブラウザではExcelの展開方式に対応していません。Microsoft EdgeまたはGoogle Chromeの最新版を使用してください。');
        files.set(name.replace(/\\/g, '/'), data);
      }
      offset += 46 + nameLength + extraLength + commentLength;
    }
    return files;
  }

  function parseXml(files, name) {
    const value = files.get(name);
    if (!value) throw new Error(`Excel内部のファイルが見つかりません: ${name}`);
    const document = new DOMParser().parseFromString(decoder.decode(value), 'application/xml');
    if (document.querySelector('parsererror')) throw new Error(`Excel内部のXMLを読み込めません: ${name}`);
    return document;
  }

  function columnIndex(reference) {
    let result = 0;
    for (const character of reference.replace(/\d/g, '')) result = result * 26 + character.charCodeAt(0) - 64;
    return result - 1;
  }

  function cellText(cell, sharedStrings) {
    const type = cell.getAttribute('t');
    if (type === 'inlineStr') return descendants(cell, 't').map(node => node.textContent || '').join('');
    const raw = descendants(cell, 'v')[0]?.textContent || '';
    return type === 's' ? (sharedStrings[Number(raw)] || '') : raw;
  }

  function normalizePath(target) {
    const parts = `xl/${target}`.split('/');
    const normalized = [];
    for (const part of parts) part === '..' ? normalized.pop() : part !== '.' && normalized.push(part);
    return normalized.join('/').replace(/^xl\/xl\//, 'xl/');
  }

  function rowsFromSheet(document, sharedStrings) {
    return descendants(document, 'row').map(row => {
      const values = [];
      for (const cell of descendants(row, 'c')) values[columnIndex(cell.getAttribute('r') || 'A1')] = cellText(cell, sharedStrings);
      return values.map(value => String(value ?? '').trim());
    });
  }

  function recordsFromRows(rows, idColumn, idPrefix) {
    const headerIndex = rows.findIndex(row => row.includes(idColumn));
    if (headerIndex < 0) throw new Error(`「${idColumn}」を含む見出し行が見つかりません。`);
    const header = rows[headerIndex];
    return rows.slice(headerIndex + 1).filter(row => row.some(value => value)).map((row, index) => {
      const item = Object.fromEntries(header.map((name, column) => [name || `列${column + 1}`, String(row[column] ?? '').trim()]));
      if (!item[idColumn]) item[idColumn] = `${idPrefix}${String(index + 1).padStart(idPrefix === 'A' ? 4 : 3, '0')}`;
      return item;
    });
  }

  async function parseXlsx(file) {
    const files = await unzip(await file.arrayBuffer());
    const workbook = parseXml(files, 'xl/workbook.xml');
    const relationships = parseXml(files, 'xl/_rels/workbook.xml.rels');
    const relationshipMap = new Map(descendants(relationships, 'Relationship').map(rel => [rel.getAttribute('Id'), rel.getAttribute('Target')]));
    const sheets = new Map(descendants(workbook, 'sheet').map(sheet => [sheet.getAttribute('name'), normalizePath(relationshipMap.get(sheet.getAttribute('r:id')) || '')]));
    const sharedStrings = files.has('xl/sharedStrings.xml')
      ? descendants(parseXml(files, 'xl/sharedStrings.xml'), 'si').map(item => descendants(item, 't').map(node => node.textContent || '').join(''))
      : [];
    const addressPath = sheets.get('住所録');
    if (!addressPath) throw new Error('「住所録」シートが見つかりません。');
    const addresses = recordsFromRows(rowsFromSheet(parseXml(files, addressPath), sharedStrings), '宛名ID', 'A');
    const senderPath = sheets.get('差出人');
    const senders = senderPath ? recordsFromRows(rowsFromSheet(parseXml(files, senderPath), sharedStrings), '差出人ID', 'S') : [];
    return { addresses, senders };
  }

  function parseCsvLine(line) {
    const values = [];
    let value = '';
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const character = line[i];
      if (character === '"' && quoted && line[i + 1] === '"') { value += '"'; i++; }
      else if (character === '"') quoted = !quoted;
      else if (character === ',' && !quoted) { values.push(value); value = ''; }
      else value += character;
    }
    values.push(value);
    return values.map(item => item.trim());
  }

  async function parseCsv(file) {
    const text = await file.text();
    const rows = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean).map(parseCsvLine);
    return { addresses: recordsFromRows(rows, '宛名ID', 'A'), senders: [] };
  }

  window.HagakiWorkbook = {
    parse(file) {
      const extension = file.name.split('.').pop().toLowerCase();
      if (extension === 'xlsx') return parseXlsx(file);
      if (extension === 'csv') return parseCsv(file);
      throw new Error('対応形式は .xlsx または .csv です。');
    }
  };
})();
