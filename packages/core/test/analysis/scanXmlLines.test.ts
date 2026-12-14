import * as assert from 'assert';
import { scanXml, walk } from '../../src/analysis/mapXmlScan';

// A node's line is the line its start tag begins on -- the line of the `<` -- not the line the tag ends on. The two
// differ when a start tag spans lines, and a tool that reports a reference at the line of its element (find usages)
// must agree with one that reports it at the line of the attribute (a rename edit) as far as the tag starts there.
const lineOf = (xml: string, tag: string): number | undefined => {
  const { root } = scanXml(xml);
  return root === undefined ? undefined : [...walk(root)].find((n) => n.tag === tag)?.line;
};

describe('the line of an element', () => {
  it('is the line of a one-line start tag', () => {
    assert.strictEqual(lineOf('<topic>\n  <body>\n    <p/>\n  </body>\n</topic>', 'p'), 3);
  });

  it('is the line the start tag begins on, when the tag spans lines', () => {
    const xml = '<topic>\n  <body>\n    <p>See <xref href="b.dita"\n       scope="local"\n       format="dita"/>.</p>\n  </body>\n</topic>';
    assert.strictEqual(lineOf(xml, 'xref'), 3);
  });

  it('is the line of the `<`, not of the attribute, when the tag begins above its attributes', () => {
    const xml = '<topic>\n  <body>\n    <p>See <xref\n       scope="local"\n       href="b.dita"/>.</p>\n  </body>\n</topic>';
    assert.strictEqual(lineOf(xml, 'xref'), 3);
  });

  it('counts the lines of the element after a multi-line start tag from the right place', () => {
    const xml = '<topic>\n  <body\n     id="b">\n    <p/>\n  </body>\n</topic>';
    assert.strictEqual(lineOf(xml, 'body'), 2);
    assert.strictEqual(lineOf(xml, 'p'), 4);
  });

  it('keeps the line right with a multi-line internal subset before the root, and with a BOM and CRLF', () => {
    const doctype = '<!DOCTYPE topic [\n<!ENTITY x "y">\n<!ENTITY z "w\nv">\n]>\n';
    assert.strictEqual(lineOf(doctype + '<topic>\n  <p\n   id="a"/>\n</topic>', 'p'), 7);
    assert.strictEqual(lineOf('\uFEFF<topic>\r\n  <p\r\n   id="a"/>\r\n</topic>', 'p'), 2);
  });
});
