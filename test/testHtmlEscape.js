'use strict';

const assert = require('node:assert/strict');
const { escapeHtml, safeCssColor } = require('../lib/htmlEscape');

describe('htmlEscape', () => {
    it('escapes markup in calendar texts', () => {
        assert.equal(escapeHtml('<img src=x onerror="alert(1)">'), '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
        assert.equal(escapeHtml("Tom & Jerry's party"), 'Tom &amp; Jerry&#39;s party');
        assert.equal(escapeHtml('Müllabfuhr Bio'), 'Müllabfuhr Bio');
        assert.equal(escapeHtml(undefined), '');
        assert.equal(escapeHtml(null), '');
        assert.equal(escapeHtml(42), '42');
    });

    it('accepts plain colors only', () => {
        assert.equal(safeCssColor('#FF0000'), '#FF0000');
        assert.equal(safeCssColor('red'), 'red');
        assert.equal(safeCssColor('rgb(255, 0, 0)'), 'rgb(255, 0, 0)');
        assert.equal(safeCssColor(' blue '), 'blue');
        assert.equal(safeCssColor('red;"><script>alert(1)</script>', '#FFFFFF'), '#FFFFFF');
        assert.equal(safeCssColor('url(javascript:alert(1))', '#FFFFFF'), '#FFFFFF');
        assert.equal(safeCssColor(undefined, '#000'), '#000');
    });
});
