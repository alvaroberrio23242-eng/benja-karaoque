const test = require('node:test');
const assert = require('node:assert/strict');
const b = require('../../static/js/buscador.js');

test('LRC sincronizado se ordena y convierte al formato del editor', () => {
  const lrc = '[00:12.50] Hola\n[01:02.5]Adios\n[00:04.00]Intro';
  assert.equal(b.lrcToEditorText(lrc), '4|Intro\n12.5|Hola\n62.5|Adios');
});

test('lineas con el mismo tiempo se unen', () => {
  assert.equal(b.lrcToEditorText('[00:05.00]uno\n[00:05.00]dos'), '5|uno dos');
});

test('varias marcas de tiempo en una linea', () => {
  assert.equal(b.lrcToEditorText('[00:01.00][00:03.00]coro'), '1|coro\n3|coro');
});

test('letra sin tiempos usa 4 segundos por linea', () => {
  assert.equal(b.plainToEditorText('Hola\n\n  Adios '), '0|Hola\n4|Adios');
});

test('lyricsToEditorText elige el convertidor correcto', () => {
  assert.equal(b.lyricsToEditorText({ synced: true, lyrics: '[00:02.00]Hola' }), '2|Hola');
  assert.equal(b.lyricsToEditorText({ synced: false, lyrics: 'Hola' }), '0|Hola');
  assert.equal(b.lyricsToEditorText(null), '');
});

test('formatDuration', () => {
  assert.equal(b.formatDuration(205), '3:25');
  assert.equal(b.formatDuration(59.6), '1:00');
  assert.equal(b.formatDuration(null), '');
});

test('URL de busqueda en YouTube escapa el texto', () => {
  assert.equal(
    b.buildYoutubeSearchUrl('Hola', 'Ana'),
    'https://www.youtube.com/results?search_query=Ana%20Hola%20karaoke'
  );
  assert.ok(b.buildYoutubeSearchUrl('A&B', '').includes('A%26B'));
});