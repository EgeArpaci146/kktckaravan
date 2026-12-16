import test from 'node:test';
import assert from 'node:assert/strict';
import { html, raw, escapeHtml, SafeHtml } from '../src/lib/html.js';

test('html: beş karakter kaçışlanır', () => {
  const out = html`<p>${`& < > " '`}</p>`;
  assert.equal(out.toString(), '<p>&amp; &lt; &gt; &quot; &#39;</p>');
  assert.ok(out instanceof SafeHtml);
});

test('html: öznitelik içinde tırnak kaçışı enjeksiyonu engeller', () => {
  const out = html`<input value="${'" onfocus="alert(1)'}">`.toString();
  assert.equal(out, '<input value="&quot; onfocus=&quot;alert(1)">');
  assert.ok(!out.includes('" onfocus="'));
});

test('html: iç içe şablon bir kez kaçışlanır (çift kaçış yok)', () => {
  const inner = html`<b>${'<i>'}</b>`;
  assert.equal(html`<p>${inner}</p>`.toString(), '<p><b>&lt;i&gt;</b></p>');
});

test('html: diziler birleştirilir, her öğe kaçışlanır; SafeHtml öğeleri olduğu gibi kalır', () => {
  const list = ['<a>', html`<em>x</em>`, 3];
  assert.equal(html`<ul>${list}</ul>`.toString(), '<ul>&lt;a&gt;<em>x</em>3</ul>');
  assert.equal(html`${[['<'], ['>']]}`.toString(), '&lt;&gt;');
});

test('html: null, undefined ve false boş dizge; 0 yazılır', () => {
  assert.equal(html`[${null}|${undefined}|${false}|${0}]`.toString(), '[|||0]');
});

test('html: raw yalnızca sabit parçayı olduğu gibi ekler, düz dizge kaçışlanır', () => {
  assert.equal(html`${raw('<br>')}${'<br>'}`.toString(), '<br>&lt;br&gt;');
  assert.equal(escapeHtml('<script>'), '&lt;script&gt;');
});

test('html: değerler dizge olmasa da (sayı, nesne) güvenle yazılır', () => {
  assert.equal(html`${12.5}`.toString(), '12.5');
  assert.equal(html`${{ toString: () => '<x>' }}`.toString(), '&lt;x&gt;');
});
