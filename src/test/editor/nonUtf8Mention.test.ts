import * as assert from 'assert';
import * as path from 'path';
import { posixPath } from '@dita-viewer/core/portable';
import { nonUtf8MayReference } from '../../editor/nonUtf8Mention';

const renames = (name: string) => [{ oldPath: path.posix.join('/ws', name), newPath: '/ws/new.dita' }];
const gbk = (body: string, encoding = 'GBK') =>
  Buffer.concat([
    Buffer.from(`<?xml version="1.0" encoding="${encoding}"?><topic><title>`, 'ascii'),
    Buffer.from([0xd6, 0xd0, 0xce, 0xc4]),
    Buffer.from('</title>', 'ascii'),
    Buffer.from(body, 'latin1'),
  ]);
const may = (bytes: Buffer, name: string) => nonUtf8MayReference('/ws/x/f.xml', bytes, renames(name), posixPath);

describe('nonUtf8MayReference', () => {
  it('finds a reference in a GBK file and ignores a GBK file without one', () => {
    assert.strictEqual(may(gbk('<xref href="../b.dita"/>'), 'b.dita'), true);
    assert.strictEqual(may(gbk('<p/>'), 'b.dita'), false);
  });

  it('reads UTF-16 by its byte order mark', () => {
    const utf16 = (body: string) => Buffer.from('\uFEFF' + body, 'utf16le');
    assert.strictEqual(may(utf16('<xref href="中.dita"/>'), '中.dita'), true);
    assert.strictEqual(may(utf16('<cfg/>'), 'b.dita'), false);
  });

  it('searches for a non-ASCII name in the declared encoding', () => {
    const bytes = Buffer.concat([gbk('<xref href="'), Buffer.from([0xd6, 0xd0]), Buffer.from('.dita"/>')]);
    assert.strictEqual(may(bytes, '中.dita'), true);
    assert.strictEqual(may(gbk('<p/>'), '中.dita'), false);
  });

  it('warns when the encoding is unknown and the name cannot be searched for', () => {
    assert.strictEqual(may(gbk('<p/>', 'x-nope'), '中.dita'), true);
    assert.strictEqual(may(gbk('<p/>', 'x-nope'), 'b.dita'), false);
  });
});
