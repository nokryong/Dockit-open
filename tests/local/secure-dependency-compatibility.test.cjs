const test = require('node:test');
const assert = require('node:assert/strict');
const { Readable } = require('node:stream');
const ExcelJS = require('exceljs');

test('updated spreadsheet dependencies preserve XLSX buffer and stream reading', async () => {
  const source = new ExcelJS.Workbook();
  const sheet = source.addWorksheet('Report');
  sheet.getCell('A1').value = 'Report';
  sheet.getCell('A1').font = { bold: true };
  sheet.mergeCells('A1:B1');
  sheet.getCell('A2').value = 42;
  sheet.getCell('B2').value = { formula: 'A2*2', result: 84 };
  const buffer = await source.xlsx.writeBuffer();

  const restored = new ExcelJS.Workbook();
  await restored.xlsx.load(buffer);
  const restoredSheet = restored.getWorksheet('Report');
  assert.equal(restoredSheet.getCell('A1').value, 'Report');
  assert.equal(restoredSheet.getCell('A1').font.bold, true);
  assert.equal(restoredSheet.getCell('B1').master.address, 'A1');
  assert.equal(restoredSheet.getCell('A2').value, 42);
  assert.deepEqual(restoredSheet.getCell('B2').value, { formula: 'A2*2', result: 84 });

  const reader = new ExcelJS.stream.xlsx.WorkbookReader(Readable.from([Buffer.from(buffer)]), {
    worksheets: 'emit', sharedStrings: 'cache', styles: 'cache'
  });
  const rows = [];
  for await (const worksheet of reader) {
    for await (const row of worksheet) rows.push(row.values);
  }
  assert.equal(rows[0][1], 'Report');
  assert.equal(rows[1][1], 42);
});

test('updated HTML parser preserves ordinary document structure', async () => {
  const { fromHtml } = await import('hast-util-from-html');
  const tree = fromHtml('<p>Document <strong>content</strong></p>', { fragment: true });
  assert.equal(tree.children[0].tagName, 'p');
  assert.equal(tree.children[0].children[1].tagName, 'strong');
  assert.equal(tree.children[0].children[1].children[0].value, 'content');
});

test('updated build tooling preserves plist, glob, archive, and subprocess APIs', async (t) => {
  const fs = require('node:fs/promises');
  const os = require('node:os');
  const path = require('node:path');
  const { createRequire } = require('node:module');
  const requireBuilder = createRequire(require.resolve('app-builder-lib/package.json'));
  const plist = requireBuilder('plist');
  const metadata = { CFBundleIdentifier: 'org.example.fixture', CFBundleVersion: '1.2.3' };
  assert.deepEqual(plist.parse(plist.build(metadata)), metadata);
  const { minimatch } = requireBuilder('minimatch');
  assert.equal(minimatch('app/file.js', 'app/**/*.js'), true);
  assert.equal(minimatch('app/file.txt', 'app/**/*.js'), false);
  const tar = requireBuilder('tar');
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'dockit-secure-tooling-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  await fs.writeFile(path.join(directory, 'fixture.txt'), 'fixture');
  await tar.create({ cwd: directory, file: path.join(directory, 'fixture.tar') }, ['fixture.txt']);
  await fs.mkdir(path.join(directory, 'output'));
  await tar.extract({ cwd: path.join(directory, 'output'), file: path.join(directory, 'fixture.tar') });
  assert.equal(await fs.readFile(path.join(directory, 'output', 'fixture.txt'), 'utf8'), 'fixture');
  const crossSpawn = require('cross-spawn');
  const result = crossSpawn.sync(process.execPath, ['-e', 'console.log("ok")'], { encoding: 'utf8' });
  assert.equal(result.status, 0);
  assert.equal(result.stdout.trim(), 'ok');
});
