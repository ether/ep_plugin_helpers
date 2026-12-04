'use strict';

const assert = require('assert');
const Module = require('module');

// Minimal Changeset stub: the "apool" passed in the test context is a plain
// object mapping attribute name -> value for the line.
const stubs = new Map([
  ['ep_etherpad-lite/static/js/Changeset', {
    opIterator: () => {
      let done = false;
      return {hasNext: () => !done, next: () => { done = true; return {}; }};
    },
    opAttributeValue: (op, key, apool) => apool[key] || '',
  }],
]);

const ctx = (value) => ({
  attribLine: '*0+1',
  apool: {heading: value},
  text: '*hello',
  lineContent: '*hello',
});

describe('lineAttributeExport', () => {
  let lineAttributeExport;
  let prevResolve, prevLoad;
  // Installed inside the describe (not as root hooks) so it chains on top of
  // whatever other test files have installed at this point.
  before(() => {
    prevResolve = Module._resolveFilename;
    prevLoad = Module._load;
    Module._resolveFilename = function (request, ...rest) {
      if (stubs.has(request)) return request;
      return prevResolve.call(this, request, ...rest);
    };
    Module._load = function (request, ...rest) {
      if (stubs.has(request)) return stubs.get(request);
      return prevLoad.call(this, request, ...rest);
    };
    ({lineAttributeExport} = require('../attributes-server'));
  });

  after(() => {
    Module._resolveFilename = prevResolve;
    Module._load = prevLoad;
  });

  describe('with tags', () => {
    let exp;
    before(() => {
      exp = lineAttributeExport({
        attr: 'heading',
        tags: ['h1', 'h2', 'h3', 'h4', 'code'],
        normalize: (v) => (v === 'h5' || v === 'h6') ? 'h4' : v,
      });
    });

    it('wraps an allowed value in its tag', async () => {
      const c = ctx('h2');
      assert.strictEqual(await exp.getLineHTMLForExport('h', c), '<h2>hello</h2>');
    });

    it('applies normalize before the allow-list check', async () => {
      const c = ctx('h6');
      assert.strictEqual(await exp.getLineHTMLForExport('h', c), '<h4>hello</h4>');
    });

    it('ignores a value that is not in tags but drops the line marker', async () => {
      const c = ctx('h5x');
      assert.strictEqual(await exp.getLineHTMLForExport('h', c), undefined);
      assert.strictEqual(c.lineContent, 'hello');
    });

    it('never emits markup from a crafted attribute value', async () => {
      for (const v of [
        'img src=x onerror=alert(1)',
        'script',
        'h1 onclick=alert(1)',
        'h1><img src=x onerror=alert(1)',
      ]) {
        const c = ctx(v);
        assert.strictEqual(await exp.getLineHTMLForExport('h', c), undefined, v);
        assert.strictEqual(c.lineContent, 'hello', v);
      }
    });
  });

  describe('without tags', () => {
    let exp;
    before(() => { exp = lineAttributeExport({attr: 'heading'}); });

    it('still exports standard heading tags', async () => {
      assert.strictEqual(await exp.getLineHTMLForExport('h', ctx('h1')), '<h1>hello</h1>');
    });

    it('rejects anything outside the default allow-list', async () => {
      assert.strictEqual(await exp.getLineHTMLForExport('h', ctx('script')), undefined);
      assert.strictEqual(
          await exp.getLineHTMLForExport('h', ctx('img src=x onerror=alert(1)')), undefined);
    });
  });
});
