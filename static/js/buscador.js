/* Buscador de canciones estilo KaraFun para Benja Karaoke.
   Usa /api/lyrics/search (LRCLIB). Sin dependencias. Todo texto externo se
   inserta como texto plano (nunca como HTML). */
(function (root) {
  'use strict';

  var MIN_CHARS = 2;
  var DEBOUNCE_MS = 450;
  var RECENT_KEY = 'bk.recent.v1';
  var RECENT_MAX = 8;
  var SECONDS_PER_UNSYNCED_LINE = 4;

  function lrcToEditorText(lrc) {
    var output = [];
    var tag = /\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
    String(lrc || '').split(/\r?\n/).forEach(function (rawLine) {
      var matches = Array.from(rawLine.matchAll(tag));
      var text = rawLine.replace(tag, '').trim();
      if (!text || !matches.length) return;
      matches.forEach(function (match) {
        var fraction = match[3] ? Number('0.' + match[3].padEnd(3, '0')) : 0;
        output.push({ time: Number(match[1]) * 60 + Number(match[2]) + fraction, text: text });
      });
    });
    output.sort(function (a, b) { return a.time - b.time; });
    var merged = [];
    output.forEach(function (line) {
      var previous = merged[merged.length - 1];
      if (previous && previous.time === line.time) previous.text += ' ' + line.text;
      else merged.push({ time: line.time, text: line.text });
    });
    return merged.map(function (line) {
      return line.time.toFixed(3).replace(/0+$/, '').replace(/\.$/, '') + '|' + line.text;
    }).join('\n');
  }

  function plainToEditorText(text) {
    return String(text || '').split(/\r?\n/)
      .map(function (line) { return line.trim(); })
      .filter(Boolean)
      .map(function (line, index) { return (index * SECONDS_PER_UNSYNCED_LINE) + '|' + line; })
      .join('\n');
  }

  function lyricsToEditorText(result) {
    if (!result) return '';
    return result.synced ? lrcToEditorText(result.lyrics || '') : plainToEditorText(result.lyrics);
  }

  function formatDuration(seconds) {
    var s = Number(seconds);
    if (!isFinite(s) || s <= 0) return '';
    s = Math.round(s);
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }

  function buildYoutubeSearchUrl(track, artist) {
    var q = [artist, track, 'karaoke'].filter(Boolean).join(' ').trim();
    return 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q);
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function init() {
    var input = document.getElementById('bkQuery');
    var goBtn = document.getElementById('bkGo');
    var statusEl = document.getElementById('bkStatus');
    var list = document.getElementById('bkResults');
    var recentBox = document.getElementById('bkRecent');
    if (!input || !goBtn || !statusEl || !list || !recentBox) return;

    var apiBase = String(root.__BENJA_API_BASE__ || '').replace(/\/+$/, '');
    var idleMessage = 'Escribe una canción o artista para ver letras disponibles.';
    var timer = 0;
    var controller = null;

    function setStatus(message, isError) {
      statusEl.textContent = message;
      statusEl.classList.toggle('error', !!isError);
    }

    function loadRecent() {
      try {
        var parsed = JSON.parse(root.localStorage.getItem(RECENT_KEY) || '[]');
        if (!Array.isArray(parsed)) return [];
        return parsed.filter(function (x) { return typeof x === 'string'; }).slice(0, RECENT_MAX);
      } catch (e) { return []; }
    }

    function storeRecent(items) {
      try { root.localStorage.setItem(RECENT_KEY, JSON.stringify(items.slice(0, RECENT_MAX))); } catch (e) { /* sin almacenamiento */ }
    }

    function renderRecent() {
      var items = loadRecent();
      recentBox.textContent = '';
      recentBox.hidden = items.length === 0;
      if (!items.length) return;
      recentBox.appendChild(el('span', 'bk-recent-label', 'Recientes:'));
      items.forEach(function (query) {
        var chip = el('button', 'bk-chip', query);
        chip.type = 'button';
        chip.addEventListener('click', function () { input.value = query; runSearch(query); });
        recentBox.appendChild(chip);
      });
      var clear = el('button', 'bk-chip bk-chip-clear', 'Borrar');
      clear.type = 'button';
      clear.addEventListener('click', function () { storeRecent([]); renderRecent(); });
      recentBox.appendChild(clear);
    }

    function saveRecent(query) {
      var items = loadRecent().filter(function (x) { return x.toLowerCase() !== query.toLowerCase(); });
      items.unshift(query);
      storeRecent(items);
      renderRecent();
    }

    function applyResult(result) {
      var text = lyricsToEditorText(result);
      var editor = document.getElementById('lyrics');
      var loadBtn = document.getElementById('loadLyrics');
      if (!text.trim() || !editor || !loadBtn) {
        setStatus('No pude convertir esa letra. Prueba con otro resultado.', true);
        return;
      }
      editor.value = text;
      var trackInput = document.getElementById('lyricsTrack');
      var artistInput = document.getElementById('lyricsArtist');
      if (trackInput) trackInput.value = result.track || '';
      if (artistInput) artistInput.value = result.artist || '';
      var errorBox = document.getElementById('lyricsError');
      if (errorBox) errorBox.textContent = '';
      loadBtn.click();
      if (errorBox && errorBox.textContent.trim()) {
        setStatus('La letra se cargó con errores: ' + errorBox.textContent.trim(), true);
        return;
      }
      var prefix = result.synced
        ? 'Letra sincronizada cargada: '
        : 'Letra sin tiempos (4 s por línea; ajústalos antes de cantar): ';
      setStatus(prefix + (result.track || '') + (result.artist ? ' — ' + result.artist : '') + '.');
      var stage = document.getElementById('stage');
      if (stage && stage.scrollIntoView) stage.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    function renderResults(results) {
      list.textContent = '';
      results.forEach(function (result) {
        var item = el('li', 'bk-item');
        var info = el('div', 'bk-info');
        info.appendChild(el('strong', 'bk-title', result.track || 'Sin título'));
        var sub = [result.artist, result.album].filter(Boolean).join(' · ');
        if (sub) info.appendChild(el('span', 'bk-sub', sub));

        var meta = el('div', 'bk-meta');
        var duration = formatDuration(result.duration);
        if (duration) meta.appendChild(el('span', 'bk-time', duration));
        meta.appendChild(el('span', result.synced ? 'bk-badge bk-badge-sync' : 'bk-badge',
          result.synced ? 'Sincronizada' : 'Solo texto'));

        var actions = el('div', 'bk-actions');
        var sing = el('button', 'bk-sing', 'Cantar');
        sing.type = 'button';
        sing.addEventListener('click', function () { applyResult(result); });
        var yt = el('a', 'bk-yt', 'Buscar video');
        yt.href = buildYoutubeSearchUrl(result.track, result.artist);
        yt.target = '_blank';
        yt.rel = 'noopener noreferrer';
        actions.appendChild(sing);
        actions.appendChild(yt);

        item.appendChild(info);
        item.appendChild(meta);
        item.appendChild(actions);
        list.appendChild(item);
      });
    }

    function runSearch(rawQuery) {
      var query = String(rawQuery || '').trim();
      clearTimeout(timer);
      if (controller) controller.abort();
      if (query.length < MIN_CHARS) {
        list.textContent = '';
        setStatus(query ? 'Escribe al menos ' + MIN_CHARS + ' caracteres.' : idleMessage);
        return;
      }
      controller = new AbortController();
      setStatus('Buscando…');
      var url = apiBase + '/api/lyrics/search?' + new URLSearchParams({ track: query, artist: '' }).toString();
      fetch(url, { headers: { Accept: 'application/json' }, signal: controller.signal })
        .then(function (response) {
          return response.json().catch(function () { return {}; }).then(function (data) {
            if (!response.ok) throw new Error(data.message || 'No se pudo buscar.');
            return data;
          });
        })
        .then(function (data) {
          var results = Array.isArray(data.results) ? data.results : [];
          renderResults(results);
          if (!results.length) {
            setStatus('Sin resultados para «' + query + '». Prueba con título y artista.');
            return;
          }
          setStatus(results.length + (results.length === 1 ? ' resultado' : ' resultados') + ' para «' + query + '».');
          saveRecent(query);
        })
        .catch(function (error) {
          if (error && error.name === 'AbortError') return;
          list.textContent = '';
          setStatus(error && error.message ? error.message : 'Error al buscar.', true);
        });
    }

    input.addEventListener('input', function () {
      clearTimeout(timer);
      timer = setTimeout(function () { runSearch(input.value); }, DEBOUNCE_MS);
    });
    input.addEventListener('keydown', function (event) {
      if (event.key === 'Enter') { event.preventDefault(); runSearch(input.value); }
    });
    goBtn.addEventListener('click', function () { runSearch(input.value); });
    renderRecent();
  }

  var api = {
    lrcToEditorText: lrcToEditorText,
    plainToEditorText: plainToEditorText,
    lyricsToEditorText: lyricsToEditorText,
    formatDuration: formatDuration,
    buildYoutubeSearchUrl: buildYoutubeSearchUrl
  };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; }
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
  }
})(typeof window !== 'undefined' ? window : globalThis);