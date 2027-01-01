// Topics, maps and glossary entries shared by the range, title and reuse tests.

export const topic = (id: string, body: string, title = id) => `<topic id="${id}"><title>${title}</title><body>${body}</body></topic>`;

export const files: Record<string, string> = {
  '/p/m.ditamap':
    '<map><keydef keys="lib" href="lib.dita"/><keydef keys="prod"><topicmeta><keywords><keyword>Acme</keyword></keywords></topicmeta></keydef>' +
    '<glossref keys="g" href="g.dita"/><glossref keys="reused" href="reused.dita"/><glossref keys="inner" href="inner.dita"/>' +
    '<glossref keys="chain" href="chain.dita"/><glossref keys="cyc" href="cyc.dita"/>' +
    '<topicref href="u.dita"/><topicref href="g.dita"/><topicref href="v.dita"/></map>',
  '/p/loop.ditamap': '<map><topicref href="a.dita"/><topicref href="loop.dita"/></map>',
  '/p/lib.dita': topic('l', '<ul><li id="s">one</li><li id="m">two</li><li id="e">three</li></ul>'),
  '/p/loop.dita': topic('b', '<ul><li id="s">first</li><li id="m" conref="a.dita#a/pull">x</li><li id="e">last</li></ul>'),
  '/p/a.dita': topic('a', '<ul><li id="pull" conref="loop.dita#b/s" conrefend="loop.dita#b/e"/></ul>'),
  '/p/deep.dita': topic('d', '<ul><li id="s">first</li><li id="m"><p conref="c.dita#c/host"/></li><li id="e">last</li></ul>'),
  '/p/c.dita': topic('c', '<ul><li id="pull" conref="deep.dita#d/s" conrefend="deep.dita#d/e"/></ul><p id="host" conref="c.dita#c/pull"/>'),
  '/p/g.dita': '<glossentry id="g"><glossterm>Gee Term</glossterm><glossdef>d</glossdef></glossentry>',
  '/p/reused.dita': '<glossentry id="r"><glossterm conref="g2.dita#g2/name"/><glossdef>d</glossdef></glossentry>',
  '/p/g2.dita': '<glossentry id="g2"><glossterm id="name">Shared Name</glossterm><glossdef>d</glossdef></glossentry>',
  '/p/terms.dita': topic('t', '<p><ph id="name">Reused <keyword keyref="prod"/></ph></p>'),
  '/p/inner.dita': '<glossentry id="i"><glossterm><ph conref="terms.dita#t/name"/></glossterm><glossdef>d</glossdef></glossentry>',
  // A conref chain: the glossterm's target itself carries a conref, which must be followed too.
  '/p/chain.dita': '<glossentry id="ch"><glossterm conref="mid.dita#m/hop"/><glossdef>d</glossdef></glossentry>',
  '/p/mid.dita': topic('m', '<p id="hop" conref="final.dita#f/leaf">fallback</p>'),
  '/p/final.dita': topic('f', '<p id="leaf">Chained Term</p>'),
  // A chain that loops back on itself: it must stop, not hang.
  '/p/cyc.dita': '<glossentry id="cy"><glossterm conref="cyc1.dita#c1/a"/><glossdef>d</glossdef></glossentry>',
  '/p/cyc1.dita': topic('c1', '<p id="a" conref="cyc2.dita#c2/b">A-fallback</p>'),
  '/p/cyc2.dita': topic('c2', '<p id="b" conref="cyc1.dita#c1/a">B-fallback</p>'),
  '/p/v.dita': topic('v', '', 'About <keyword keyref="prod"/> <term keyref="g"/>'),
};
