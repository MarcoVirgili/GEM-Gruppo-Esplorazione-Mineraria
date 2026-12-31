'use strict';

(function () {
  var DATA = window.GEM_DATA;
  if (!DATA || !Array.isArray(DATA.sezioni)) {
    var sc = document.getElementById('view-schede');
    if (sc) {
      sc.innerHTML = '<div class="empty-state"><strong>Errore:</strong> impossibile caricare <code>data/mines_data.js</code>. Verifica che la cartella <code>data/</code> sia presente accanto a <code>index.html</code>.</div>';
    }
    return;
  }

  var CAT_SHORT = {
    alunite: '1. Alunite',
    galena_piombo: '2. Galena e Piombo',
    ferro_pirite: '3. Ferro e Pirite',
    caolino_altri: '4. Caolino e Altri',
    minori_saggi: '5. Minori e Saggi'
  };

  var CAT_COLOR = {
    alunite: '#B5651D',
    galena_piombo: '#1B4775',
    ferro_pirite: '#9E2A2B',
    caolino_altri: '#5C7222',
    minori_saggi: '#5C6F82'
  };

  var allSites = [];
  var sitesByKey = {};
  DATA.sezioni.forEach(function (sec) {
    sec.siti.forEach(function (sito) {
      sito._searchBlob = [
        sito.nome,
        sito.sinonimi,
        sito.minerali,
        sito.localita_gps,
        sito.epoca_fonti,
        sito.stato_attuale,
        sito.storia,
        sito.strutture,
        sito.mineralogia,
        sito.esplorazioni,
        (sito.fonti_post || []).join(' '),
        sito.model3d ? (sito.model3d.title + ' ' + sito.model3d.subtitle + ' modello 3d stereonet cuneo') : ''
      ].join(' ').toLowerCase();
      allSites.push(sito);
      sitesByKey[sito.key] = sito;
    });
  });

  var state = {
    view: 'schede',
    category: 'all',
    query: '',
    onlyGps: false,
    onlySafety: false
  };

  var lbState = {
    photos: [],
    index: 0,
    title: '',
    postUrl: ''
  };

  var mapState = {
    loading: false,
    ready: false,
    failed: false,
    instance: null,
    layerGroup: null
  };

  // DOM refs
  var elToolbar = document.getElementById('toolbar');
  var elMobileToggle = document.getElementById('mobile-toolbar-toggle');
  var elMobileSummary = document.getElementById('mobile-summary');
  var elMobileClose = document.getElementById('mobile-drawer-close');
  var elSearch = document.getElementById('search-input');
  var elClear = document.getElementById('search-clear');
  var elCatPills = document.getElementById('category-pills');
  var elFilterRow = document.getElementById('filter-row');
  var elToggleGps = document.getElementById('toggle-gps');
  var elToggleSafety = document.getElementById('toggle-safety');
  var elResultsCount = document.getElementById('results-count');
  var elResetFilters = document.getElementById('reset-filters');
  var elViewSchede = document.getElementById('view-schede');
  var elViewTabella = document.getElementById('view-tabella');
  var elViewMappa = document.getElementById('view-mappa');
  var elViewAppendice = document.getElementById('view-appendice');
  var elLightbox = document.getElementById('lightbox');
  var elLbImg = document.getElementById('lb-img');
  var elLbTitle = document.getElementById('lb-title');
  var elLbCredit = document.getElementById('lb-credit');
  var elLbCounter = document.getElementById('lb-counter');
  var elLbPostLink = document.getElementById('lb-post-link');
  var elLbPrev = document.getElementById('lb-prev');
  var elLbNext = document.getElementById('lb-next');
  var elToast = document.getElementById('toast');

  function esc(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function linkify(text) {
    var safe = esc(text);
    return safe.replace(/(https?:\/\/[^\s<|]+)/g, function (url) {
      var clean = url.replace(/[.,;)\]]+$/, '');
      var tail = url.slice(clean.length);
      return '<a href="' + clean + '" target="_blank" rel="noopener noreferrer">' + clean + '</a>' + tail;
    });
  }

  function showToast(msg) {
    elToast.textContent = msg;
    elToast.hidden = false;
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(function () {
      elToast.hidden = true;
    }, 2200);
  }

  function populateHeader() {
    var meta = DATA.metadata || {};
    var stats = DATA.stats || {};
    document.getElementById('hero-title').textContent = meta.titolo || 'Miniere dei Monti della Tolfa';
    document.getElementById('hero-subtitle').textContent = meta.sottotitolo || '';
    if (meta.fonte_gruppo) {
      document.getElementById('hero-fb-link').href = meta.fonte_gruppo;
    }
    document.getElementById('stat-extracted').textContent = meta.post_unici_estratti || 0;
    document.getElementById('stat-analyzed').textContent = meta.post_rilevanti_analizzati || 0;
    document.getElementById('stat-schede').textContent = stats.totale_schede || allSites.length;
    document.getElementById('stat-photos').textContent = stats.totale_foto || 0;

    var mb = document.getElementById('method-body');
    mb.innerHTML =
      '<p><strong>Fonte:</strong> <a href="' + esc(meta.fonte_gruppo) + '" target="_blank" rel="noopener noreferrer">' + esc(meta.fonte_gruppo) + '</a> (gruppo creato il ' + esc(meta.creazione_gruppo) + ')</p>' +
      '<p><strong>Data generazione:</strong> ' + esc(meta.data_generazione) + '</p>' +
      '<p><strong>Copertura:</strong> ' + esc(meta.stato_snapshot) + '</p>' +
      '<p><strong>Documentazione fotografica:</strong> ' + esc(stats.totale_foto) + ' foto rappresentative da post originali del gruppo GEM (' + esc(stats.schede_con_foto) + ' schede su ' + esc(stats.totale_schede) + ' coperte; unica scheda priva di foto: <em>Discenderia / Tunnel della Pista dei 100 Metri</em>, post solo video).</p>' +
      '<p><strong>Criterio di redazione:</strong> ' + esc(meta.nota_metodologica) + '</p>';
  }

  function buildCategoryPills() {
    var html = '<button type="button" class="cat-pill is-active" data-cat="all">Tutte (' + allSites.length + ')</button>';
    DATA.sezioni.forEach(function (sec) {
      var label = CAT_SHORT[sec.id] || sec.titolo;
      html += '<button type="button" class="cat-pill" data-cat="' + esc(sec.id) + '">' + esc(label) + ' (' + sec.siti.length + ')</button>';
    });
    elCatPills.innerHTML = html;
  }

  function getFilteredSites() {
    var q = state.query.trim().toLowerCase();
    var terms = q ? q.split(/\s+/).filter(Boolean) : [];
    return allSites.filter(function (sito) {
      if (state.category !== 'all' && sito.secId !== state.category) return false;
      if (state.onlyGps && (!sito.coords || sito.coords.length === 0)) return false;
      if (state.onlySafety && !sito.hasSafetyWarning) return false;
      if (terms.length > 0) {
        for (var i = 0; i < terms.length; i++) {
          if (sito._searchBlob.indexOf(terms[i]) === -1) return false;
        }
      }
      return true;
    });
  }

  function renderGallery(sito) {
    if (!sito.photos || sito.photos.length === 0) return '';
    var cls = sito.photos.length === 1 ? 'gallery gallery--1' : 'gallery gallery--2';
    var items = sito.photos.map(function (ph, idx) {
      return (
        '<figure class="gallery__item">' +
          '<button type="button" class="gallery__btn" data-lb-key="' + esc(sito.key) + '" data-lb-idx="' + idx + '" aria-label="Ingrandisci foto ' + (idx + 1) + ' di ' + esc(sito.nome) + '">' +
            '<img class="gallery__img" src="' + esc(ph.src) + '" alt="' + esc(sito.nome + ' — ' + ph.caption) + '" loading="lazy" width="' + esc(ph.width || '') + '" height="' + esc(ph.height || '') + '">' +
            '<span class="gallery__zoom">⤢ Ingrandisci</span>' +
          '</button>' +
          '<figcaption class="gallery__cap">' + esc(ph.caption) + '</figcaption>' +
        '</figure>'
      );
    }).join('');
    return '<div class="' + cls + '">' + items + '</div>';
  }

  function renderModel3d(sito) {
    if (!sito.model3d || !sito.model3d.src) return '';
    var m = sito.model3d;
    var csvBtn = m.csv
      ? '<a class="model3d-btn model3d-btn--ghost" href="' + esc(m.csv) + '" download>⬇ CSV (57 misure)</a>'
      : '';
    return (
      '<section class="model3d-box" aria-label="' + esc(m.title || 'Modello 3D interattivo') + '">' +
        '<div class="model3d-box__head">' +
          '<div class="model3d-box__info">' +
            '<div class="model3d-box__eyebrow">🧊 Modello 3D &amp; Analisi Cinematica</div>' +
            '<h4 class="model3d-box__title">' + esc(m.title || 'Modello 3D Interattivo') + '</h4>' +
            (m.subtitle ? '<p class="model3d-box__sub">' + esc(m.subtitle) + '</p>' : '') +
          '</div>' +
          '<div class="model3d-box__actions">' +
            csvBtn +
            '<a class="model3d-btn model3d-btn--primary" href="' + esc(m.src) + '" target="_blank" rel="noopener noreferrer">Schermo intero ↗</a>' +
          '</div>' +
        '</div>' +
        '<div class="model3d-box__stage">' +
          '<iframe class="model3d-frame" src="' + esc(m.src + (m.src.indexOf('?') === -1 ? '?v=20261231d' : '&v=20261231d')) + '" title="' + esc(m.title || 'Modello 3D') + '" allowfullscreen></iframe>' +
          '<button type="button" class="model3d-guard" data-model3d-activate aria-label="Tocca per interagire con il modello 3D">' +
            '<span class="model3d-guard__pill">👆 Tocca per interagire con il 3D</span>' +
          '</button>' +
          '<button type="button" class="model3d-unlock-btn" data-model3d-deactivate aria-label="Torna a scorrere la pagina">✕ Torna a scorrere</button>' +
        '</div>' +
      '</section>'
    );
  }

  function renderMetaRow(label, valueHtml) {
    if (!valueHtml) return '';
    return '<tr><th>' + esc(label) + '</th><td>' + valueHtml + '</td></tr>';
  }

  function renderGpsChips(coords) {
    if (!coords || coords.length === 0) return '';
    return '<div class="gps-links">' + coords.map(function (c, i) {
      var lbl = coords.length > 1 ? 'Google Maps #' + (i + 1) + ' (' + c.lat.toFixed(4) + ', ' + c.lng.toFixed(4) + ')' : 'Apri su Google Maps (' + c.lat.toFixed(5) + ', ' + c.lng.toFixed(5) + ')';
      var href = 'https://www.google.com/maps?q=' + c.lat + ',' + c.lng;
      return '<a class="gps-chip" href="' + href + '" target="_blank" rel="noopener noreferrer">📍 ' + esc(lbl) + ' ↗</a>';
    }).join('') + '</div>';
  }

  function renderSchedeView(filtered) {
    if (filtered.length === 0) {
      elViewSchede.innerHTML = '<div class="empty-state">Nessuna scheda corrisponde ai filtri selezionati. Prova a modificare la ricerca o azzera i filtri.</div>';
      return;
    }
    var grouped = {};
    filtered.forEach(function (s) {
      if (!grouped[s.secId]) grouped[s.secId] = [];
      grouped[s.secId].push(s);
    });

    var html = '';
    DATA.sezioni.forEach(function (sec) {
      var list = grouped[sec.id];
      if (!list || list.length === 0) return;
      html += '<div class="section-block" id="sec-' + esc(sec.id) + '">';
      html += '<div class="section-header">';
      html += '<h2 class="section-header__title">' + esc(sec.titolo) + '</h2>';
      html += '<p class="section-header__desc">' + esc(sec.descrizione) + '</p>';
      html += '</div>';

      list.forEach(function (sito) {
        var safetyBanner = '';
        if (sito.hasSafetyWarning) {
          safetyBanner = '<div class="safety-alert"><strong>⚠ Nota di sicurezza / degrado:</strong> ' + esc(sito.stato_attuale) + '</div>';
        }
        var badges = '<span class="badge badge--' + esc(sito.secId) + '">' + esc(CAT_SHORT[sito.secId] || sito.secId) + '</span>';
        if (sito.coords && sito.coords.length > 0) {
          badges += '<span class="badge badge--gps">📍 GPS</span>';
        }
        if (sito.model3d && sito.model3d.src) {
          badges += '<span class="badge badge--3d">🧊 Modello 3D</span>';
        }
        if (sito.hasSafetyWarning) {
          badges += '<span class="badge badge--safety">⚠ Attenzione</span>';
        }

        var localitaHtml = esc(sito.localita_gps) + renderGpsChips(sito.coords);
        var metaRows =
          renderMetaRow('Denominazioni / Sinonimi', esc(sito.sinonimi)) +
          renderMetaRow('Minerali e Sostanze', esc(sito.minerali)) +
          renderMetaRow('Località / Coordinate GPS', localitaHtml) +
          renderMetaRow('Epoca e Fonti Storiche', esc(sito.epoca_fonti)) +
          renderMetaRow('Stato Attuale / Note', esc(sito.stato_attuale));

        var prose = '';
        if (sito.storia) prose += '<p><strong class="prose-label">Storia e documentazione:</strong> ' + esc(sito.storia) + '</p>';
        if (sito.strutture) prose += '<p><strong class="prose-label">Strutture e caratteristiche:</strong> ' + esc(sito.strutture) + '</p>';
        if (sito.mineralogia) prose += '<p><strong class="prose-label">Mineralogia e geologia:</strong> ' + esc(sito.mineralogia) + '</p>';
        if (sito.esplorazioni) prose += '<p><strong class="prose-label">Esplorazioni e segnalazioni GEM:</strong> ' + esc(sito.esplorazioni) + '</p>';

        var sourcesHtml = '';
        if (sito.fonti_post && sito.fonti_post.length > 0) {
          sourcesHtml = '<div class="sources-box"><strong>Fonti nel gruppo GEM:</strong><ul class="sources-list">' +
            sito.fonti_post.map(function (fp) { return '<li>' + linkify(fp) + '</li>'; }).join('') +
            '</ul></div>';
        }

        html +=
          '<article class="mine-card" id="' + esc(sito.key) + '">' +
            '<div class="mine-card__top">' +
              '<div class="mine-card__title-wrap">' +
                '<div class="mine-card__badges">' + badges + '</div>' +
                '<h3 class="mine-card__title">' + esc(sito.nome) + '</h3>' +
              '</div>' +
              '<button type="button" class="copy-link-btn" data-copy-key="' + esc(sito.key) + '" title="Copia link diretto a questa scheda">🔗 Copia link</button>' +
            '</div>' +
            safetyBanner +
            '<table class="meta-grid"><tbody>' + metaRows + '</tbody></table>' +
            '<div class="mine-prose">' + prose + '</div>' +
            renderGallery(sito) +
            sourcesHtml +
            renderModel3d(sito) +
          '</article>';
      });

      html += '</div>';
    });

    elViewSchede.innerHTML = html;
  }

  function renderTabellaView(filtered) {
    if (filtered.length === 0) {
      elViewTabella.innerHTML = '<div class="empty-state">Nessuna riga corrisponde ai filtri selezionati.</div>';
      return;
    }
    var grouped = {};
    filtered.forEach(function (s) {
      if (!grouped[s.secId]) grouped[s.secId] = [];
      grouped[s.secId].push(s);
    });

    var rows = '';
    DATA.sezioni.forEach(function (sec) {
      var list = grouped[sec.id];
      if (!list || list.length === 0) return;
      rows += '<tr class="group-row"><td colspan="5">' + esc(sec.titolo) + ' (' + list.length + ')</td></tr>';
      list.forEach(function (s) {
        var nameSub = s.sinonimi && s.sinonimi !== 'Non indicati'
          ? '<div style="font-size:0.76rem;color:#5C6F82;font-weight:400;margin-top:0.15rem">' + esc(s.sinonimi) + '</div>'
          : '';
        rows +=
          '<tr>' +
            '<td><button type="button" class="table-jump-btn" data-jump-key="' + esc(s.key) + '">' + esc(s.nome) + '</button>' + nameSub + '</td>' +
            '<td>' + esc(s.minerali) + '</td>' +
            '<td>' + esc(s.localita_gps) + renderGpsChips(s.coords) + '</td>' +
            '<td>' + esc(s.epoca_fonti) + '</td>' +
            '<td>' + esc(s.stato_attuale) + '</td>' +
          '</tr>';
      });
    });

    elViewTabella.innerHTML =
      '<div class="section-header">' +
        '<h2 class="section-header__title">Quadro Riepilogativo Generale</h2>' +
        '<p class="section-header__desc">Clicca sul nome di una miniera per aprire la sua scheda completa con fotografie e fonti.</p>' +
      '</div>' +
      '<div class="table-card"><div class="table-scroll"><table class="data-table">' +
        '<thead><tr><th>Sito e Sinonimi</th><th>Minerali Principali</th><th>Località / GPS</th><th>Epoca / Fonti</th><th>Stato Attuale</th></tr></thead>' +
        '<tbody>' + rows + '</tbody>' +
      '</table></div></div>';
  }

  function renderMappaView(filtered) {
    var gpsSites = filtered.filter(function (s) { return s.coords && s.coords.length > 0; });
    var totalPts = 0;
    gpsSites.forEach(function (s) { totalPts += s.coords.length; });

    var tableRows = '';
    gpsSites.forEach(function (s) {
      s.coords.forEach(function (c) {
        tableRows +=
          '<tr>' +
            '<td><button type="button" class="table-jump-btn" data-jump-key="' + esc(s.key) + '">' + esc(s.nome) + '</button></td>' +
            '<td><span class="badge badge--' + esc(s.secId) + '">' + esc(CAT_SHORT[s.secId] || s.secId) + '</span></td>' +
            '<td style="font-variant-numeric:tabular-nums">' + c.lat.toFixed(6) + ', ' + c.lng.toFixed(6) + '</td>' +
            '<td><a class="gps-chip" href="https://www.google.com/maps?q=' + c.lat + ',' + c.lng + '" target="_blank" rel="noopener noreferrer">Apri Maps ↗</a></td>' +
          '</tr>';
      });
    });

    if (!elViewMappa.dataset.initialized) {
      elViewMappa.innerHTML =
        '<div class="section-header">' +
          '<h2 class="section-header__title">Mappa Interattiva dei Punti GPS</h2>' +
          '<p class="section-header__desc">Visualizzazione dei siti per cui i post del gruppo GEM riportano coordinate GPS esplicite (area Monti della Tolfa).</p>' +
        '</div>' +
        '<div class="map-card">' +
          '<div id="leaflet-map" class="map-canvas"></div>' +
          '<div id="map-status" class="map-status">Caricamento mappa OpenStreetMap...</div>' +
        '</div>' +
        '<div class="table-card"><div class="table-scroll"><table class="data-table">' +
          '<thead><tr><th>Sito</th><th>Categoria</th><th>Coordinate (WGS84)</th><th>Link Esterno</th></tr></thead>' +
          '<tbody id="map-table-body"></tbody>' +
        '</table></div></div>';
      elViewMappa.dataset.initialized = '1';
    }

    var tbody = document.getElementById('map-table-body');
    if (tbody) {
      tbody.innerHTML = tableRows || '<tr><td colspan="4" style="text-align:center;color:#5C6F82;padding:1.25rem">Nessun sito con coordinate GPS corrisponde ai filtri attuali.</td></tr>';
    }

    var statusEl = document.getElementById('map-status');
    if (statusEl && mapState.ready) {
      statusEl.textContent = totalPts + ' punti GPS mostrati per ' + gpsSites.length + ' schede (OpenStreetMap).';
    }

    if (state.view === 'mappa') {
      ensureLeafletAndPlot(gpsSites, totalPts);
    }
  }

  function ensureLeafletAndPlot(gpsSites, totalPts) {
    var statusEl = document.getElementById('map-status');
    if (mapState.ready) {
      plotMarkers(gpsSites, totalPts);
      setTimeout(function () {
        if (mapState.instance) mapState.instance.invalidateSize();
      }, 100);
      return;
    }
    if (mapState.failed) {
      if (statusEl) {
        statusEl.textContent = 'Mappa interattiva non disponibile offline. Tutte le ' + totalPts + ' coordinate restano consultabili e apribili su Google Maps nella tabella qui sotto.';
      }
      return;
    }
    if (mapState.loading) return;

    mapState.loading = true;
    var css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
    document.head.appendChild(css);

    var script = document.createElement('script');
    script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    script.onload = function () {
      mapState.loading = false;
      if (!window.L) {
        mapState.failed = true;
        ensureLeafletAndPlot(gpsSites, totalPts);
        return;
      }
      var mapEl = document.getElementById('leaflet-map');
      mapState.instance = window.L.map(mapEl).setView([42.155, 11.915], 12);
      window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 18,
        attribution: '&copy; OpenStreetMap'
      }).addTo(mapState.instance);
      mapState.layerGroup = window.L.layerGroup().addTo(mapState.instance);
      mapState.ready = true;
      var currentFiltered = getFilteredSites().filter(function (s) { return s.coords && s.coords.length > 0; });
      var pts = 0;
      currentFiltered.forEach(function (s) { pts += s.coords.length; });
      plotMarkers(currentFiltered, pts);
      setTimeout(function () { mapState.instance.invalidateSize(); }, 120);
    };
    script.onerror = function () {
      mapState.loading = false;
      mapState.failed = true;
      ensureLeafletAndPlot(gpsSites, totalPts);
    };
    document.head.appendChild(script);
  }

  function plotMarkers(gpsSites, totalPts) {
    if (!mapState.ready || !mapState.layerGroup) return;
    mapState.layerGroup.clearLayers();
    var bounds = [];
    gpsSites.forEach(function (sito) {
      var color = CAT_COLOR[sito.secId] || '#1B365D';
      var thumb = sito.photos && sito.photos.length > 0
        ? '<img class="map-popup__thumb" src="' + esc(sito.photos[0].src) + '" alt="' + esc(sito.nome) + '">'
        : '';
      sito.coords.forEach(function (c) {
        bounds.push([c.lat, c.lng]);
        var marker = window.L.circleMarker([c.lat, c.lng], {
          radius: 8,
          fillColor: color,
          color: '#ffffff',
          weight: 2,
          opacity: 1,
          fillOpacity: 0.92
        });
        var popupHtml =
          '<div style="min-width:190px;max-width:240px">' +
            '<div style="font-weight:700;color:#1B365D;font-size:0.9rem">' + esc(sito.nome) + '</div>' +
            thumb +
            '<div style="font-size:0.78rem;color:#4B5563;margin-top:0.2rem">' + esc(CAT_SHORT[sito.secId] || '') + ' · ' + c.lat.toFixed(5) + ', ' + c.lng.toFixed(5) + '</div>' +
            '<button type="button" class="map-popup__btn" data-jump-key="' + esc(sito.key) + '">Apri scheda</button>' +
          '</div>';
        marker.bindPopup(popupHtml);
        marker.addTo(mapState.layerGroup);
      });
    });

    if (bounds.length > 0) {
      mapState.instance.fitBounds(bounds, { padding: [36, 36], maxZoom: 15 });
    }
    var statusEl = document.getElementById('map-status');
    if (statusEl) {
      statusEl.textContent = totalPts + ' punti GPS mostrati per ' + gpsSites.length + ' schede (OpenStreetMap). Clicca un segnaposto per i dettagli.';
    }
  }

  function renderAppendiceView() {
    var q = state.query.trim().toLowerCase();
    var terms = q ? q.split(/\s+/).filter(Boolean) : [];

    function matches(text) {
      if (terms.length === 0) return true;
      var low = text.toLowerCase();
      for (var i = 0; i < terms.length; i++) {
        if (low.indexOf(terms[i]) === -1) return false;
      }
      return true;
    }

    var fuori = (DATA.siti_fuori_tolfa || []).filter(function (item) {
      return matches(item.nome + ' ' + item.note);
    });
    var docs = (DATA.documenti_fonti || []).filter(function (item) {
      return matches(item.categoria + ' ' + item.riferimento + ' ' + item.note);
    });

    var fuoriRows = fuori.map(function (it) {
      return '<tr><td style="font-weight:700;color:#1B365D;width:32%">' + esc(it.nome) + '</td><td>' + esc(it.note) + '</td></tr>';
    }).join('') || '<tr><td colspan="2" style="text-align:center;color:#5C6F82;padding:1.2rem">Nessuna voce trovata per la ricerca corrente.</td></tr>';

    var docRows = docs.map(function (it) {
      return '<tr><td style="font-weight:700;color:#1B365D;width:25%">' + esc(it.categoria) + '</td><td style="width:45%">' + linkify(it.riferimento) + '</td><td>' + esc(it.note) + '</td></tr>';
    }).join('') || '<tr><td colspan="3" style="text-align:center;color:#5C6F82;padding:1.2rem">Nessuna fonte trovata per la ricerca corrente.</td></tr>';

    elViewAppendice.innerHTML =
      '<div class="section-header">' +
        '<h2 class="section-header__title">6. Siti Esterni ai Monti della Tolfa Citati per Confronto</h2>' +
        '<p class="section-header__desc">Miniere, fonderie, cave e parchi geominerari fuori comprensorio menzionati nei post come esempi gestionali o termini di confronto.</p>' +
      '</div>' +
      '<div class="table-card"><div class="table-scroll"><table class="data-table">' +
        '<thead><tr><th>Sito / Area</th><th>Dettagli e Riferimenti nei Post</th></tr></thead>' +
        '<tbody>' + fuoriRows + '</tbody>' +
      '</table></div></div>' +
      '<div class="section-header" style="margin-top:2rem">' +
        '<h2 class="section-header__title">Appendice: Bibliografia, Mappe Storiche, File e Studi</h2>' +
        '<p class="section-header__desc">Repertorio ragionato delle relazioni archivistiche, carte storiche, file KMZ, documenti della scheda File del gruppo e collegamenti video.</p>' +
      '</div>' +
      '<div class="table-card"><div class="table-scroll"><table class="data-table">' +
        '<thead><tr><th>Categoria</th><th>Documenti / Riferimenti</th><th>Contenuto / Rilevanza</th></tr></thead>' +
        '<tbody>' + docRows + '</tbody>' +
      '</table></div></div>';

    return { fuoriCount: fuori.length, docCount: docs.length };
  }

  var VIEW_SHORT = {
    schede: 'Schede',
    tabella: 'Tabella',
    mappa: 'Mappa GPS',
    appendice: 'Fuori Tolfa & Fonti'
  };

  function getActiveFilterCount() {
    var c = 0;
    if (state.category !== 'all') c++;
    if (state.query.trim() !== '') c++;
    if (state.onlyGps) c++;
    if (state.onlySafety) c++;
    return c;
  }

  function updateMobileToggleLabel() {
    if (!elToolbar || !elMobileToggle) return;
    var isOpen = elToolbar.classList.contains('is-open');
    var fc = getActiveFilterCount();
    elMobileToggle.classList.toggle('has-filters', fc > 0);
    if (isOpen) {
      elMobileToggle.textContent = '✕ Chiudi ▲';
    } else if (fc > 0) {
      elMobileToggle.textContent = '☰ Menu e Filtri (' + fc + ') ▾';
    } else {
      elMobileToggle.textContent = '☰ Menu e Filtri ▾';
    }
  }

  function setMobileDrawer(open) {
    if (!elToolbar || !elMobileToggle) return;
    elToolbar.classList.toggle('is-open', !!open);
    elMobileToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    updateMobileToggleLabel();
  }

  function render() {
    var filtered = getFilteredSites();
    var hasActiveFilter = getActiveFilterCount() > 0;
    elResetFilters.hidden = !hasActiveFilter;
    elClear.hidden = state.query.length === 0;
    elFilterRow.style.display = state.view === 'appendice' ? 'none' : '';

    // Toggle panels
    elViewSchede.hidden = state.view !== 'schede';
    elViewTabella.hidden = state.view !== 'tabella';
    elViewMappa.hidden = state.view !== 'mappa';
    elViewAppendice.hidden = state.view !== 'appendice';

    document.querySelectorAll('.view-tab').forEach(function (btn) {
      var active = btn.getAttribute('data-view') === state.view;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });

    if (state.view === 'schede') {
      renderSchedeView(filtered);
      elResultsCount.textContent = 'Visualizzate ' + filtered.length + ' di ' + allSites.length + ' schede';
      if (elMobileSummary) elMobileSummary.textContent = VIEW_SHORT.schede + ' · ' + filtered.length + '/' + allSites.length;
    } else if (state.view === 'tabella') {
      renderTabellaView(filtered);
      elResultsCount.textContent = 'Righe mostrate: ' + filtered.length + ' di ' + allSites.length + ' schede';
      if (elMobileSummary) elMobileSummary.textContent = VIEW_SHORT.tabella + ' · ' + filtered.length;
    } else if (state.view === 'mappa') {
      renderMappaView(filtered);
      var gpsCount = filtered.filter(function (s) { return s.coords && s.coords.length > 0; }).length;
      elResultsCount.textContent = 'Schede con GPS: ' + gpsCount + ' (su ' + filtered.length + ' filtrate)';
      if (elMobileSummary) elMobileSummary.textContent = VIEW_SHORT.mappa + ' · ' + gpsCount;
    } else if (state.view === 'appendice') {
      var counts = renderAppendiceView();
      elResultsCount.textContent = counts.fuoriCount + ' siti esterni · ' + counts.docCount + ' categorie documentali';
      if (elMobileSummary) elMobileSummary.textContent = VIEW_SHORT.appendice;
    }

    updateMobileToggleLabel();
  }

  function jumpToScheda(key) {
    setMobileDrawer(false);
    state.view = 'schede';
    state.category = 'all';
    state.query = '';
    state.onlyGps = false;
    state.onlySafety = false;
    elSearch.value = '';
    elToggleGps.setAttribute('aria-pressed', 'false');
    elToggleSafety.setAttribute('aria-pressed', 'false');
    document.querySelectorAll('.cat-pill').forEach(function (p) {
      p.classList.toggle('is-active', p.getAttribute('data-cat') === 'all');
    });
    render();
    setTimeout(function () {
      var target = document.getElementById(key);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        target.classList.add('is-highlighted');
        setTimeout(function () { target.classList.remove('is-highlighted'); }, 2200);
        try { history.replaceState(null, '', '#' + key); } catch (e) {}
      }
    }, 60);
  }

  // Lightbox
  function openLightbox(key, idx) {
    var sito = sitesByKey[key];
    if (!sito || !sito.photos || !sito.photos[idx]) return;
    lbState.photos = sito.photos;
    lbState.index = idx;
    lbState.title = sito.nome;
    lbState.postUrl = sito.postUrl || '';
    updateLightbox();
    elLightbox.hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function updateLightbox() {
    var ph = lbState.photos[lbState.index];
    if (!ph) return;
    elLbImg.src = ph.src;
    elLbImg.alt = lbState.title + ' — ' + ph.caption;
    elLbTitle.textContent = lbState.title;
    elLbCredit.textContent = ph.caption;
    elLbCounter.textContent = (lbState.index + 1) + ' / ' + lbState.photos.length;
    if (lbState.postUrl && /^https?:\/\//.test(lbState.postUrl)) {
      elLbPostLink.href = lbState.postUrl;
      elLbPostLink.hidden = false;
    } else {
      elLbPostLink.hidden = true;
    }
    var multi = lbState.photos.length > 1;
    elLbPrev.hidden = !multi;
    elLbNext.hidden = !multi;
  }

  function closeLightbox() {
    elLightbox.hidden = true;
    document.body.style.overflow = '';
    elLbImg.src = '';
  }

  function stepLightbox(delta) {
    if (lbState.photos.length <= 1) return;
    lbState.index = (lbState.index + delta + lbState.photos.length) % lbState.photos.length;
    updateLightbox();
  }

  // Event listeners
  if (elMobileToggle) {
    elMobileToggle.addEventListener('click', function () {
      var isOpen = elToolbar && elToolbar.classList.contains('is-open');
      setMobileDrawer(!isOpen);
    });
  }

  if (elMobileClose) {
    elMobileClose.addEventListener('click', function () {
      setMobileDrawer(false);
    });
  }

  elSearch.addEventListener('input', function () {
    state.query = elSearch.value;
    render();
  });

  elSearch.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') {
      setMobileDrawer(false);
      elSearch.blur();
    }
  });

  elClear.addEventListener('click', function () {
    state.query = '';
    elSearch.value = '';
    elSearch.focus();
    render();
  });

  elCatPills.addEventListener('click', function (e) {
    var btn = e.target.closest('.cat-pill');
    if (!btn) return;
    state.category = btn.getAttribute('data-cat');
    document.querySelectorAll('.cat-pill').forEach(function (p) {
      p.classList.toggle('is-active', p === btn);
    });
    setMobileDrawer(false);
    render();
  });

  elToggleGps.addEventListener('click', function () {
    state.onlyGps = !state.onlyGps;
    elToggleGps.setAttribute('aria-pressed', state.onlyGps ? 'true' : 'false');
    render();
  });

  elToggleSafety.addEventListener('click', function () {
    state.onlySafety = !state.onlySafety;
    elToggleSafety.setAttribute('aria-pressed', state.onlySafety ? 'true' : 'false');
    render();
  });

  elResetFilters.addEventListener('click', function () {
    state.category = 'all';
    state.query = '';
    state.onlyGps = false;
    state.onlySafety = false;
    elSearch.value = '';
    elToggleGps.setAttribute('aria-pressed', 'false');
    elToggleSafety.setAttribute('aria-pressed', 'false');
    document.querySelectorAll('.cat-pill').forEach(function (p) {
      p.classList.toggle('is-active', p.getAttribute('data-cat') === 'all');
    });
    render();
  });

  document.querySelectorAll('.view-tab, [data-jump-view]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var view = btn.getAttribute('data-view') || btn.getAttribute('data-jump-view');
      if (!view) return;
      state.view = view;
      setMobileDrawer(false);
      render();
      try { history.replaceState(null, '', '#' + view); } catch (e) {}
      if (btn.hasAttribute('data-jump-view')) {
        var mainEl = document.getElementById('main-content');
        if (mainEl) mainEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  });

  document.addEventListener('click', function (e) {
    if (elToolbar && elToolbar.classList.contains('is-open') && !e.target.closest('#toolbar')) {
      setMobileDrawer(false);
    }
    var lbTrigger = e.target.closest('[data-lb-key]');
    if (lbTrigger) {
      openLightbox(lbTrigger.getAttribute('data-lb-key'), parseInt(lbTrigger.getAttribute('data-lb-idx'), 10) || 0);
      return;
    }
    var jumpBtn = e.target.closest('[data-jump-key]');
    if (jumpBtn) {
      jumpToScheda(jumpBtn.getAttribute('data-jump-key'));
      return;
    }
    var copyBtn = e.target.closest('[data-copy-key]');
    if (copyBtn) {
      var key = copyBtn.getAttribute('data-copy-key');
      var baseUrl = window.location.href.split('#')[0];
      var link = baseUrl + '#' + key;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(link).then(function () {
          showToast('Link copiato negli appunti!');
        }).catch(function () {
          showToast('Link: #' + key);
        });
      } else {
        showToast('Link: #' + key);
      }
      try { history.replaceState(null, '', '#' + key); } catch (err) {}
      return;
    }
    var m3dActivate = e.target.closest('[data-model3d-activate]');
    if (m3dActivate) {
      var stageEl = m3dActivate.closest('.model3d-box__stage');
      if (stageEl) stageEl.classList.add('is-interactive');
      return;
    }
    var m3dDeactivate = e.target.closest('[data-model3d-deactivate]');
    if (m3dDeactivate) {
      var stageEl2 = m3dDeactivate.closest('.model3d-box__stage');
      if (stageEl2) stageEl2.classList.remove('is-interactive');
      return;
    }
    if (e.target.closest('[data-lb-close]')) {
      closeLightbox();
    }
  });

  elLbPrev.addEventListener('click', function () { stepLightbox(-1); });
  elLbNext.addEventListener('click', function () { stepLightbox(1); });

  document.addEventListener('keydown', function (e) {
    if (elLightbox.hidden) return;
    if (e.key === 'Escape') closeLightbox();
    else if (e.key === 'ArrowLeft') stepLightbox(-1);
    else if (e.key === 'ArrowRight') stepLightbox(1);
  });

  // Init
  populateHeader();
  buildCategoryPills();

  var initialHash = (window.location.hash || '').replace(/^#/, '');
  if (initialHash === 'tabella' || initialHash === 'mappa' || initialHash === 'appendice' || initialHash === 'schede') {
    state.view = initialHash;
    render();
  } else if (initialHash && sitesByKey[initialHash]) {
    render();
    setTimeout(function () { jumpToScheda(initialHash); }, 80);
  } else {
    render();
  }
})();
