/* =========================================================================
 * app-colonies.js — the colonial screen: crop catalogue, colony plates,
 * planting, the plot grid, the inspector and the colony tabs.
 *
 * The economy itself (growth, hands per plot, hire costs) lives in app-crew.js.
 * ========================================================================= */
(function () {
  'use strict';

  var A = window.ArtRace;
  var G = window.ArtRaceGame.G;
  var CFG = A.CFG;
  var pictureFor = function (slug) { return A.art ? A.art.pictureFor(slug) : null; };
  function el(id) { return document.getElementById(id); }
  function h(s) { return String(s).replace(/[&<>"]/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
  }); }
  function show(node, on) { node.hidden = !on; }
  function log(line) {
    G.log.unshift({ day: G.day, text: line });
    if (G.log.length > 120) G.log.pop();
  }

  var crew = window.ArtRaceCrew;
  /* crew constants (plain numbers, read once) */
  var PLOTS_PER_COLONY = crew.PLOTS_PER_COLONY;
  var MAX_FIELD_WORKERS = crew.MAX_FIELD_WORKERS;
  var MAX_COLONY_WORKERS = crew.MAX_COLONY_WORKERS;
  var WORKER_HIRE_COST = crew.WORKER_HIRE_COST;
  var plotPriceFor = crew.plotPriceFor;
  var WORKER_SPEED = crew.WORKER_SPEED;
  var WORKER_YIELD = crew.WORKER_YIELD;
  var UPGRADE_SPEED = crew.UPGRADE_SPEED;
  var UPGRADE_YIELD = crew.UPGRADE_YIELD;
  var UPGRADES = crew.UPGRADES;
  /* crew functions (hoisted in app-crew.js, which loads before this file) */
  var colonyFields = crew.colonyFields, fieldById = crew.fieldById;
  var plotField = crew.plotField, fieldGrowthRate = crew.fieldGrowthRate;
  var fieldYield = crew.fieldYield, fieldDaysLeft = crew.fieldDaysLeft;
  var fieldProgressPct = crew.fieldProgressPct;
  var colonyHired = crew.colonyHired, colonyAssigned = crew.colonyAssigned;
  var colonyIdle = crew.colonyIdle, colonyHeldUnits = crew.colonyHeldUnits;
  var plantCrop = crew.plantCrop, harvestField = crew.harvestField;
  var hireWorker = crew.hireWorker, assignWorker = crew.assignWorker;
  var unassignWorker = crew.unassignWorker, upgradeField = crew.upgradeField;
  var selectField = crew.selectField, endColonyDay = crew.endColonyDay;
  var colonyAction = crew.colonyAction;
  /* app-core.js publishes these; call them at click time */
  var renderAll = function () { return A.app.renderAll(); };
  var checkEnd = function () { return A.app.checkEnd(); };
  var advanceDay = function (silent) { return A.app.advanceDay(silent); };
  var beginVoyage = function () { return A.app.beginVoyage.apply(null, arguments); };
  var syncWorldMap = function () { return A.mapView && A.mapView.sync ? A.mapView.sync() : undefined; };
  var thumb = function (w) { return A.art ? A.art.thumb(w) : ''; };
  /* app-shell.js owns the modal; read it at call time so load order is free */
  var dialog = function () { return A.shell.dialog.apply(null, arguments); };
  var closeDialog = function () { return A.shell.closeDialog(); };

  /* ---------- colonial plantations & crops -------------------------------- *
   * The colony economy: sail to a colony, lay out fields, grow a crop, then
   * sell the harvest at the London / New York trade desks. Colonies only exist
   * as artwork (kol1..kol6 + the commodity plates in new\), so the balance is
   * authored here.
   * ---------------------------------------------------------------------- */

  /* the trade exchanges that pay a premium for a colonial crop */
  var TRADE_HUB_IDS = { london: true, newyork: true, tokio: true };
  var CROPS = [
    { id: 'kakao',  label: 'Cocoa',    slug: 'kakao',  days: 12, cost: 900,  base: 2340 },
    { id: 'tee',    label: 'Tea',      slug: 'tee',    days: 10, cost: 750,  base: 1980 },
    { id: 'kaffee', label: 'Coffee',   slug: 'kaffee', days: 14, cost: 1100, base: 2880 },
    { id: 'tabak',  label: 'Tobacco',  slug: 'tabak',  days: 16, cost: 1000, base: 2700 },
    { id: 'stoffe', label: 'Textiles', slug: 'stoffe', days: 20, cost: 1500, base: 4140 }
  ];
  /* Two historically characteristic tradable goods per location.
     Existing fields and harvested inventory remain untouched in saved games. */
  var COLONY_CROP_IDS = {
    guatemala: ['kakao','kaffee'],
    jamaica: ['kaffee','tabak'],
    trinidad: ['kakao','kaffee'],
    ceylon: ['tee','stoffe'],
    kuba: ['tabak','kaffee'],
    brazil: ['kaffee','kakao'],
    bengalen: ['stoffe','tee'],
    goldcoast: ['kakao','stoffe'],
    indien: ['tee','stoffe'],
    indonesien: ['kaffee','tee'],
    australien: ['stoffe','tee'],
    rio: ['kaffee','kakao']
  };
  function colonyAllowsCrop(colonyId,cropId){
    return !!(COLONY_CROP_IDS[colonyId] && COLONY_CROP_IDS[colonyId].indexOf(cropId)!==-1);
  }
  var CROP_BY_ID = {};
  CROPS.forEach(function (c) { CROP_BY_ID[c.id] = c; });

  /* Distinct regional demand: the best hub may pay 50%+ above the weakest.
     Base multipliers do not alter harvest yields or freight costs. */
  var TRADE_HUB_MULT = {
    london:  { kakao: 1.05, tee: 1.45, kaffee: 0.90, tabak: 1.12, stoffe: 0.90 },
    newyork: { kakao: 1.35, tee: 0.90, kaffee: 1.50, tabak: 0.90, stoffe: 1.25 },
    tokio:   { kakao: 1.60, tee: 1.00, kaffee: 1.00, tabak: 1.55, stoffe: 1.55 }
  };

  /* The four colonies you can actually sail to (each carries its own plate). */
  /* Koordinaten korrigiert für realistische Mercator-Projektion (X: 0=180°W, 1=180°E; Y: 0=Süd, 1=Nord) */
  var COLONIES = [
    { id: 'guatemala', label: 'Guatemala', sub: 'Cocoa & coffee colony', mapX: 0.215, mapY: 0.600, pic: 'kolonie1',
      bg: 'linear-gradient(to bottom, #8b9f7a 0%, #6b7d5a 40%, #5a6948 100%)',
      plots: null
    },
    { id: 'jamaica', label: 'Jamaica', sub: 'Sugar & coffee island', mapX: 0.310, mapY: 0.655, pic: 'jamaica',
      bg: 'linear-gradient(to bottom, #7fa885 0%, #5d8363 40%, #4a6b50 100%)',
      plots: null
    },
    { id: 'trinidad', label: 'Trinidad', sub: 'Cocoa & coffee island', mapX: 0.330, mapY: 0.600, pic: 'trinidad',
      bg: 'linear-gradient(to bottom, #9fa87c 0%, #7d8a5f 40%, #62704a 100%)',
      plots: null
    },
    { id: 'ceylon', label: 'Ceylon', sub: 'Tea highlands', mapX: 0.735, mapY: 0.700, pic: 'tee',
      bg: 'linear-gradient(to bottom, #6b8f6e 0%, #4d6d50 40%, #3a5740 100%)',
      plots: null
    },
    { id: 'kuba', label: 'Cuba', sub: 'Sugar & tobacco island', mapX: 0.275, mapY: 0.690, pic: 'tabak',
      bg: 'linear-gradient(to bottom, #a89a6d 0%, #87794f 40%, #6b603d 100%)',
      plots: null
    },
    { id: 'brazil', label: 'Pernambuco', sub: 'Sugar & coffee coast', mapX: 0.390, mapY: 0.400, pic: 'brasilien',
      bg: 'linear-gradient(to bottom, #6f8f5c 0%, #547040 35%, #3f5731 100%)',
      plots: null
    },
    { id: 'bengalen', label: 'Bengal', sub: 'Jute & indigo delta', mapX: 0.825, mapY: 0.735, pic: 'stoffe',
      bg: 'linear-gradient(to bottom, #8a8f63 0%, #6b7049 40%, #545a38 100%)',
      plots: null
    },
    { id: 'goldcoast', label: 'Gold Coast', sub: 'Cocoa hinterland', mapX: 0.470, mapY: 0.600, pic: 'kakao',
      bg: 'linear-gradient(to bottom, #97874f 0%, #7a6c3c 40%, #615530 100%)',
      plots: null
    },
    { id: 'indien', label: 'India', sub: 'Cotton, indigo & tea', mapX: 0.700, mapY: 0.660, pic: 'indien',
      bg: 'linear-gradient(to bottom, #9a8154 0%, #7b6440 40%, #5f4c31 100%)',
      plots: null
    },
    { id: 'indonesien', label: 'Dutch East Indies', sub: 'Spice islands & coffee', mapX: 0.790, mapY: 0.560, pic: 'indonesien',
      bg: 'linear-gradient(to bottom, #6b9a7a 0%, #4d7a5c 40%, #3a5f46 100%)',
      plots: null
    },
    { id: 'australien', label: 'Australia', sub: 'Wool stations & vineyards', mapX: 0.845, mapY: 0.290, pic: 'australien',
      bg: 'linear-gradient(to bottom, #b0925e 0%, #8e7449 40%, #6d5838 100%)',
      plots: null
    },
    { id: 'rio', label: 'Rio de Janeiro', sub: 'Coffee hills & sugar coast', mapX: 0.4083, mapY: 0.3450, pic: 'rio',
      bg: 'linear-gradient(to bottom, #7a9a6a 0%, #5c7a50 40%, #45603d 100%)',
      plots: null
    }
  ];
  var COLONY_BY_ID = {};
  COLONIES.forEach(function (c) { COLONY_BY_ID[c.id] = c; });

  /* Deterministic, day-driven produce price (no extra RNG state). */
  function hash2(s) {
    var h = 0;
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return h;
  }
  function cropPriceOnDay(crop, hubId, day) {
    var mult = (TRADE_HUB_MULT[hubId] || {})[crop.id] || 1;
    /* Two commodity cycles: strong but smooth day-to-day movements.
       The rare three-day demand rush is abrupt and can roughly double
       yesterday's price. All hubs use the same daily pricing function,
       including auto-sale on a shipment's arrival day. */
    var seed = hash2(crop.id + ':' + hubId);
    var phase = (seed % 1000) * 0.01;
    var wave = 1.02 + 0.43 * Math.sin(day * 0.13 + phase)
                    + 0.22 * Math.sin(day * 0.037 + phase * 1.7);
    var rushDay = (day + (seed % 59)) % 59;
    var demandRush = rushDay < 3 ? 1.85 : 1;
    /* Scale the market quote once, so manual and automated sales, displays
       and historical charts all agree on the same difficulty-adjusted price. */
    var level=A.DIFFICULTY[G.difficulty] || A.DIFFICULTY.Easy;
    return Math.max(1, Math.round(crop.base * mult * Math.max(0.35, wave) * demandRush * level.tradeIncome));
  }

  function cropPrice(crop,hubId){return cropPriceOnDay(crop,hubId,G.day);}

  /* Plantagen-Koordinaten korrigiert für realistische Weltkarte */

    var PLACES = (function () {
    var list = [];
    A.cities.forEach(function (c) {
      list.push({ slug: c.id, label: c.name, sub: c.country + ' · ' + c.regionName,
                  kind: TRADE_HUB_IDS[c.id] ? 'trade' : 'city', mapX: c.mapX, mapY: c.mapY, city: c });
    });
    COLONIES.forEach(function (c) {
      if (A.city(c.id)) return;
      list.push({ slug: 'colony-' + c.id, label: c.label, sub: c.sub, kind: 'colony', mapX: c.mapX, mapY: c.mapY, colony: c, colonyId: c.id });
    });
    return list;
  })();

  var PLACE_BY_SLUG = {};
  PLACES.forEach(function (p) { PLACE_BY_SLUG[p.slug] = p; });


  /* The travel chart. `map.js` draws the whole plate on a canvas — pins,
     routes and the moving craft included; this only builds the empty stage
     plus the legend, and syncWorldMap() fills the stage once the panel is in
     the document (a canvas needs a laid-out parent to size to). */

  function sailToColony(colonyId) {
    var colony = COLONY_BY_ID[colonyId];
    if (!colony || G.colonyId || !G.started || G.ended) return;
    if (G.voyage) { log('You are already en route to ' + G.voyage.toName + '.'); return; }
    window.ArtRaceGame.api.startPassage(A.city(G.cityId), colony, colony.id);
  }

  function sailBack() {
    var colony = COLONY_BY_ID[G.colonyId];
    var to = A.city(G.colonyReturnCityId);
    if (colony && to) {
      var days = A.ticketDays(colony, to);
      for (var i = 0; i < days; i++) advanceDay(true);
      log('Sailed back to ' + to.name + ' (' + days + ' day(s)).');
    }
    G.colonyId = null;
    G.colonyReturnCityId = null;
    G.colonyMenu = 'unterkunft';
    G.selectedFieldId = null;
    crew.multiSelect.ids = {};
    G.plantCropId = null;
    show(el('colony'), false);
    if (A.shell && A.shell.resumeClock) A.shell.resumeClock();
    renderAll();
  }

  /* Travel from the plantation. The old screen only offered "sail back" to
     the port of departure; the player can also cross to a neighbouring colony
     or any city, so the button lists every reachable place with the price and
     the crossing time the chart distance implies. */
  /* Travel from the plantation shows the chart, not a list: the player should
     see where the colony lies before choosing a port. The list under the chart
     stays as the fallback for a touch screen and for naming prices exactly. */
  function openColonyTravel() {
    var colony = COLONY_BY_ID[G.colonyId];
    if (!colony) return;
    if (G.voyage) { log('You are already en route to ' + G.voyage.toName + '.'); return; }
    G.colonyTravel = true;
    G.colonyMenu = 'reise';
    renderColony();
    if (A.mapView && A.mapView.sync) A.mapView.sync();
  }

  /* The rows under the colony chart — the same destinations, in days order. */
  function colonyTravelRowsHTML() {
    var colony = COLONY_BY_ID[G.colonyId];
    if (!colony) return '';
    var rows = colonyDestinations().map(function (d) {
      var target = d.city || COLONY_BY_ID[d.colonyId];
      var price = A.ticketPrice(colony, target);
      var days = A.ticketDays(colony, target);
      d.price = price;
      d.days = days;
      return d;
    });
    rows.sort(function (a, b) { return a.days - b.days || a.price - b.price; });
    return rows.map(function (d) {
      var price = d.price;
      var days = d.days;
      var de=window.ArtRaceLanguage && window.ArtRaceLanguage.get()==='de';
      var kind=d.kind==='colony'?(de?'Kolonie · Anbau':'Colony · Farming'):(d.kind==='trade'?(de?'Stadt · Handel':'City · Trade'):(de?'Stadt':'City'));
      var cropIds=(COLONY_CROP_IDS[d.colonyId]||[]);
      var sub=d.kind==='colony'?(de?'Anbau: ':'Produce: ')+cropIds.map(function(id){return (CROP_BY_ID[id]||{}).label||id;}).join(', '):d.sub;
      var poor = price > G.cash;
      var disabled = poor ? ' disabled aria-disabled="true" title="Not enough cash"' : '';
      return '<button type="button" class="dest-row' + (poor ? ' is-poor' : '') + '" data-colony="depart" data-dest="' + h(d.slug) + '"' +
        ' data-price="' + price + '" data-days="' + days + '"' + disabled + '>' +
        '<span class="dest-name">' + h(d.label) + '</span>' +
        '<span class="dest-kind">' + kind + '</span>' +
        '<span class="dest-sub">' + h(sub || '') + '</span>' +
        '<span class="dest-meta">' + A.money(price) + ' · ' + days + 'd</span>' +
        '<span class="dest-leg" aria-hidden="true">' + days + 'd · ' + A.money(price) + '</span>' +
        '</button>';
    }).join('');
  }

  /* Hovering (or pressing on) a destination row draws the passage on the
     chart and shows the fare beside the name. Nothing is booked here: the row
     only asks for confirmation once it is clicked. */
  function bindDestHover(list) {
    if (!list || list.__hoverBound) return;
    list.__hoverBound = true;
    function rowOf(ev) {
      var t = ev.target;
      while (t && t !== list && !(t.classList && t.classList.contains('dest-row'))) t = t.parentNode;
      return t && t !== list ? t : null;
    }
    function enter(ev) {
      var row = rowOf(ev);
      if (!row) return;
      list.querySelectorAll('.dest-row.is-hover').forEach(function (r) {
        if (r !== row) r.classList.remove('is-hover');
      });
      row.classList.add('is-hover');
      if (A.mapView && A.mapView.preview) A.mapView.preview(row.getAttribute('data-dest'));
    }
    function leave(ev) {
      var row = rowOf(ev);
      if (row) row.classList.remove('is-hover');
      if (A.mapView && A.mapView.clear) A.mapView.clear();
    }
    list.addEventListener('mouseover', enter);
    list.addEventListener('mouseout', leave);
    /* touch has no hover: a tap shows the preview, the same tap's click asks */
    list.addEventListener('touchstart', enter, { passive: true });
  }

  /* Everything the plantation can be left for: every city and every other
     colony, with the price and duration the chart distance implies. The
     current colony, and any art city that doubles as a colony, are excluded
     by id so the list never offers a trip to where the player already is. */
  function travelDestinations(originId) {
    var out=[];
    A.cities.forEach(function(c){
      if(c.id!==originId)out.push({slug:c.id,label:c.name,sub:c.country+' · '+c.regionName,
        kind:TRADE_HUB_IDS[c.id]?'trade':'city',city:c,colonyId:null,mapX:c.mapX,mapY:c.mapY});
    });
    COLONIES.forEach(function(c){
      if(c.id!==originId && !A.city(c.id))out.push({slug:'colony-'+c.id,label:c.label,
        sub:c.sub,kind:'colony',city:null,colonyId:c.id,mapX:c.mapX,mapY:c.mapY});
    });
    return out;
  }
  function colonyDestinations(){return travelDestinations(G.colonyId);}

  /* Leaves the plantation for another colony or a city. The passage is a
     normal voyage, so the chart animates it and the days tick by exactly as
     they do from a port; the colony screen simply closes first. */
  function departFromColony(slug) {
    var colony = COLONY_BY_ID[G.colonyId];
    if (!colony || !G.started || G.ended) return;
    if (G.voyage) { log('You are already en route to ' + G.voyage.toName + '.'); return; }
    var dest = null;
    var list = colonyDestinations();
    for (var i = 0; i < list.length; i++) if (list[i].slug === slug) { dest = list[i]; break; }
    if (!dest) return;
    var target = dest.city || COLONY_BY_ID[dest.colonyId];
    var price = A.ticketPrice(colony, target);
    var days = A.ticketDays(colony, target);
    if (price > G.cash) {
      log('The passage to ' + dest.label + ' costs ' + A.money(price) + '.');
      renderColony();
      return;
    }
    /* A row click only asks: the voyage is booked from the confirmation. */
    confirmDeparture(dest, colony, target, price, days);
  }

  /* The one question before the money is spent: destination, price, days. */
  function confirmDeparture(dest, colony, target, price, days) {
    A.shell.dialog(
      'Travel to ' + dest.label + '?',
      '<div class="confirm-leg">' +
        '<p class="confirm-head">From <b>' + h(colony.label) + '</b> to <b>' + h(dest.label) + '</b></p>' +
        '<div class="confirm-grid">' +
          '<div><span>Travel time</span><b>' + days + ' days</b></div>' +
          '<div><span>Fare</span><b>' + A.money(price) + '</b></div>' +
          '<div><span>Cash afterwards</span><b>' + A.money(G.cash - price) + '</b></div>' +
        '</div>' +
        '<p class="confirm-note">The plantation stays worked while you are away. Arrival on day ' +
          (G.day + days) + '.</p>' +
      '</div>',
      [
        { label: 'Cancel', onClick: function () {
            A.shell.closeDialog();
            if (A.mapView && A.mapView.clear) A.mapView.clear();
          } },
        { label: 'Yes, sail', primary: true, onClick: function () {
            A.shell.closeDialog();
            bookPassage(dest, colony, target, price, days);
          } }
      ],
      'confirm-dialog'
    );
    if (A.mapView && A.mapView.preview) A.mapView.preview(dest.slug);
  }

  function bookPassage(dest, colony, target, price, days) {
    if (!colony || !G.started || G.ended) return;
    if (G.voyage) { log('You are already en route to ' + G.voyage.toName + '.'); return; }
    if (price > G.cash) return;
    /* the ship leaves from the plantation the player stands on; G.cityId keeps
       naming the port the player last docked at */
    G.colonyId = null;
    G.colonyMenu = 'plantage';
    G.colonyTravel = false;
    G.selectedFieldId = null;
    G.plantCropId = null;
    show(el('colony'), false);
    if (!window.ArtRaceGame.api.startPassage(colony, target, dest.colonyId || null)) {
      renderColony();
      return;
    }
    if (A.shell && A.shell.resumeClock) A.shell.resumeClock();
    renderAll();
  }

  function openColony() {
    show(el('colony'), true);
    var colonyContent=el('colony-content');
    if(colonyContent)colonyContent.scrollTop=0;
    renderColony();
  }

  function renderColony() {
    var colony = COLONY_BY_ID[G.colonyId];
    if (!colony) return;
    if (G.colonyMenu === 'lager') G.colonyMenu = 'handel';
    if (G.colonyMenu === 'arbeiter') G.colonyMenu = 'plantage';
    el('colony-title').textContent = colony.label;
    el('colony-sub').textContent = colony.sub;
    /* Use the imported colony picture behind the plantation, with a subtle
       veil so the plots and their controls stay readable. */
    var colonyPicture=pictureFor(colony.pic);
    var colonyScreen=document.querySelector('#colony .colony-screen');
    if(colonyScreen)colonyScreen.style.setProperty('--colony-scene-art',colonyPicture?'url("'+colonyPicture.file.replace(/["\\]/g,'')+'")':'none');
    /* the date lives in the top-right calendar of this bar, not in the cash chip */
    el('colony-cash').textContent = 'Cash ' + A.money(G.cash) + ' · ' + colonyFields().length + ' field(s)';
    el('colony-warehouse').textContent = 'Ashore ' + crew.colonyUnits() + ' crate(s)';
    /* the day clock has a copy on this screen; keep it in step with the state */
    if (A.shell && A.shell.paintClock) A.shell.paintClock();
    /* The header is a read-only summary. Automation is controlled from the field toolbar. */
    var autoBtn = el('colony-autopilot');
    if (autoBtn) {
      var autoN = colonyFields().filter(function (x) { return crew.fieldAutoOn(x); }).length;
      autoBtn.textContent = 'Auto: ' + autoN + '/' + colonyFields().length;
      autoBtn.title = 'Automated fields (change in the field toolbar)';
    }

    /* Update menu buttons */
    Array.prototype.forEach.call(document.querySelectorAll('.colony-menu-btn'), function (btn) {
      var menu = btn.getAttribute('data-menu');
      btn.classList.toggle('active', menu === G.colonyMenu);
    });
    
    /* Show/hide views */
    show(el('colony-view-unterkunft'), G.colonyMenu === 'unterkunft');
    show(el('colony-view-plantage'), G.colonyMenu === 'plantage');
    show(el('colony-view-handel'), G.colonyMenu === 'handel');
    show(el('colony-view-reise'), G.colonyMenu === 'reise');
    
    /* The chart is mounted on demand: the stage has to be visible before the
       renderer measures it, and syncWorldMap() picks the colony stage only
       while G.colonyTravel is set — opening the tab directly (the menu button,
       not openColonyTravel) has to arm that flag itself. */
    if (G.colonyMenu === 'reise') {
      G.colonyTravel = true;
      /* Reuse the exact same map/legend/Europe-World controls as city travel.
         Keep the mounted canvas between renders instead of rebuilding it. */
      var colonyStage = el('colony-wm-stage');
      if (colonyStage && !colonyStage.classList.contains('worldmap') && A.mapView && A.mapView.render) {
        colonyStage.outerHTML = A.mapView.render('colony-wm-stage');
      }
      var dl = el('colony-dest-list');
      if (dl) {
        dl.innerHTML = colonyTravelRowsHTML();
        bindDestHover(dl);
      }
      if (A.mapView && A.mapView.sync) A.mapView.sync();
    } else {
      G.colonyTravel = false;
      if (A.mapView && A.mapView.clear) A.mapView.clear();
    }
    
    /* Render plantage view (only when visible) */
    if (G.colonyMenu === 'plantage') {
      var availCrops = COLONY_CROP_IDS[G.colonyId] || [];
      if (!G.plantCropId || !colonyAllowsCrop(G.colonyId, G.plantCropId)) {
        G.plantCropId = availCrops.length ? availCrops[0] : null;
      }
      var topBar = el('farm-hayday-topbar');
      if (topBar) topBar.innerHTML = farmTopBarHTML();
      el('colony-field-toolbar').innerHTML = colonyMultiBarHTML();
      el('colony-palette').innerHTML = colonyPaletteHTML();
      el('colony-workers').innerHTML = colonyWorkersHTML();
      var grid = el('colony-grid');
      var gridScroll = grid.scrollTop;
      var diorama = window.PlantationArt && window.PlantationArt.enabled(G.colonyId);
      grid.classList.toggle('plantation-diorama', !!diorama);
      grid.innerHTML = colonyGridHTML();
      grid.scrollTop = gridScroll;
      grid.style.background = diorama ? '' : (colony.bg || '');
      grid.style.backgroundImage = diorama ? '' : (colony.bg || 'none');
      grid.style.backgroundSize = diorama ? '' : 'cover';
      grid.style.backgroundPosition = diorama ? '' : 'center';
      if (diorama) window.PlantationArt.paint(grid, G.colonyId);
      bindGridSwipe(grid);
      el('colony-inspector').innerHTML = colonyInspectorHTML();
      var de = window.ArtRaceLanguage && window.ArtRaceLanguage.get() === 'de';
      el('colony-hint').textContent = de
        ? 'Tippe oder wische über reife Felder zum Ernten. Tippe auf freie Parzellen zum Säen.'
        : 'Tap or swipe ripe fields to harvest. Tap empty plots to sow seeds.';
    }

    /* Render handel view */
    if (G.colonyMenu === 'handel') {
      el('colony-handel-content').innerHTML = colonyTradeHTML();
    }
    

  }

  function cropThumb(crop, cls) {
    var pic = pictureFor(crop.slug);
    return pic ? '<img class="crop-thumb' + (cls ? ' ' + cls : '') + '" src="' + pic.file + '" alt="' + h(crop.label) + '" />' : '';
  }

  function colonyPaletteHTML() {
    var available = COLONY_CROP_IDS[G.colonyId] || [];
    var cards = CROPS.filter(function(c){return available.indexOf(c.id)!==-1;}).map(function (c) {
      var indicative = cropPrice(c, 'london');
      return '<button type="button" class="crop-tile' + (G.plantCropId === c.id ? ' selected' : '') + '" aria-pressed="' + (G.plantCropId === c.id ? 'true' : 'false') + '" draggable="true"' +
        ' data-drag-crop="' + c.id + '" data-colony="arm" data-crop="' + c.id + '"' +
        ' title="Drag onto a free plot, or click then click a plot">' +
        cropThumb(c) +
        '<div class="crop-tile-info">' +
          '<span class="crop-tile-label">' + h(c.label) + '</span>' +
          '<span class="crop-tile-meta">' + c.days + 'd · seed ' + A.money(c.cost) + '</span>' +
          '<span class="crop-tile-land">plot ' + A.money(plotPriceFor(c)) + '</span>' +
          '<span class="crop-tile-prov">~' + A.money(indicative) + '/u at trade desk</span>' +
        '</div>' +
        '</button>';
    }).join('');
    return '<h3 class="colony-panel-title">Crops · 2 local specialities</h3>' + cards;
  }

  function colonyWorkersHTML() {
    var hired = colonyHired();
    var assigned = colonyAssigned();
    var idle = colonyIdle();
    var maxed = hired >= MAX_COLONY_WORKERS;
    var afford = G.cash >= WORKER_HIRE_COST;
    var german = window.ArtRaceLanguage && window.ArtRaceLanguage.get() === 'de';

    var title = german ? 'Arbeitskräfte' : 'Workers';
    var hiredLabel = german ? 'eingestellt' : 'hired';
    var workingLabel = german ? 'im Einsatz' : 'working';
    var idleLabel = german ? 'frei' : 'idle';
    var hireBtn = (german ? 'Einstellen · ' : 'Hire · ') + A.money(WORKER_HIRE_COST);

    return '<h3 class="colony-panel-title">' + title + '</h3>' +
      '<div class="colony-workers-row">' +
        '<div class="colony-workers-totals">' +
          '<span class="colony-worker-num">' + hired + '</span><span class="colony-worker-label">' + hiredLabel + '</span>' +
          '<span class="colony-worker-num">' + assigned + '</span><span class="colony-worker-label">' + workingLabel + '</span>' +
          '<span class="colony-worker-num">' + idle + '</span><span class="colony-worker-label">' + idleLabel + '</span>' +
        '</div>' +
        '<button class="btn buy" data-colony="hire"' + ((!maxed && afford) ? '' : ' disabled') + '>' + hireBtn + '</button>' +
      '</div>';
  }

  /* Only the fields in use plus one free plot are drawn: that free plot is the
     drop target / click target for laying out the next field. */
  function colonyGridHTML() {
    var cells = [];
    var shown = 0;
    for (var i = 0; i < PLOTS_PER_COLONY; i++) {
      if (plotField(i)) { cells.push(colonyPlotHTML(i)); shown++; }
    }
    if (shown < PLOTS_PER_COLONY) {
      for (var j = 0; j < PLOTS_PER_COLONY; j++) {
        if (!plotField(j)) { cells.push(colonyPlotHTML(j)); break; }
      }
    }
    return cells.join('');
  }

  /* Hay Day Farm Top Bar: quick seed selection and instant harvest-all button */
  function farmTopBarHTML() {
    var colony = COLONY_BY_ID[G.colonyId];
    if (!colony) return '';
    var available = COLONY_CROP_IDS[G.colonyId] || [];
    var de = window.ArtRaceLanguage && window.ArtRaceLanguage.get() === 'de';

    var ripeFields = colonyFields().filter(function (f) { return f.ripe; });
    var ripeCount = ripeFields.length;

    var seedsHTML = available.map(function (cid) {
      var c = CROP_BY_ID[cid];
      if (!c) return '';
      var isSelected = G.plantCropId === cid;
      var emoji = { kakao: '🍫', kaffee: '☕', tabak: '🍂', tee: '🍵', stoffe: '🧵' }[cid] || '🌱';
      return '<button type="button" class="farm-seed-btn' + (isSelected ? ' is-active' : '') + '"' +
        ' data-colony="arm" data-crop="' + cid + '"' +
        ' title="' + (de ? 'Saatgut auswählen' : 'Select seed') + '">' +
        '<span class="farm-seed-icon">' + emoji + '</span>' +
        '<span class="farm-seed-info">' +
          '<span class="farm-seed-title">' + h(c.label) + '</span>' +
          '<span class="farm-seed-meta">' + c.days + (de ? 'T · ' : 'd · ') + A.money(c.cost) + '</span>' +
        '</span>' +
        (isSelected ? '<span class="farm-seed-check">✓</span>' : '') +
        '</button>';
    }).join('');

    var harvestBtn = '';
    if (ripeCount > 0) {
      harvestBtn = '<button type="button" class="farm-harvest-all-btn btn buy" data-colony="harvest-all">' +
        '<span class="farm-harvest-all-icon">🌾</span> ' +
        '<span>' + (de ? 'Alle ernten (' + ripeCount + ')' : 'Harvest All (' + ripeCount + ')') + '</span>' +
        '</button>';
    }

    return '<div class="farm-hayday-bar">' +
      '<div class="farm-seed-group">' +
        '<span class="farm-seed-label">' + (de ? 'Saatgut:' : 'Seeds:') + '</span>' +
        seedsHTML +
      '</div>' +
      (harvestBtn ? '<div class="farm-harvest-group">' + harvestBtn + '</div>' : '') +
    '</div>';
  }

  function showFloatingHarvest(plotEl, crop, yieldUnits) {
    if (!plotEl) return;
    var rect = plotEl.getBoundingClientRect();
    var floater = document.createElement('div');
    floater.className = 'farm-harvest-floater';
    var emoji = crop ? ({ kakao: '🍫', kaffee: '☕', tabak: '🍂', tee: '🍵', stoffe: '🧵' }[crop.id] || '🌾') : '🌾';
    floater.innerHTML = '<span class="floater-emoji">' + emoji + '</span> +' + yieldUnits + ' ' + (crop ? crop.label : '');
    floater.style.left = (rect.left + rect.width / 2) + 'px';
    floater.style.top = (rect.top + rect.height / 3) + 'px';
    document.body.appendChild(floater);
    setTimeout(function () { floater.remove(); }, 950);
  }

  function bindGridSwipe(grid) {
    if (!grid || grid._swipeBound) return;
    grid._swipeBound = true;
    var isDown = false;
    var touchedPlots = new Set();

    grid.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      isDown = true;
      touchedPlots.clear();
      handlePlotTarget(e.target);
    });

    window.addEventListener('pointerup', function () {
      isDown = false;
      touchedPlots.clear();
    });

    grid.addEventListener('pointermove', function (e) {
      if (!isDown) return;
      var target = document.elementFromPoint(e.clientX, e.clientY);
      if (target) handlePlotTarget(target);
    });

    function handlePlotTarget(target) {
      var plot = target && target.closest('.plot');
      if (!plot) return;
      var plotIdx = plot.getAttribute('data-plot');
      if (touchedPlots.has(plotIdx)) return;

      if (plot.classList.contains('plot--planted') && plot.classList.contains('ripe')) {
        touchedPlots.add(plotIdx);
        var fid = parseInt(plot.getAttribute('data-field'), 10);
        var f = fieldById(fid);
        var crop = f ? CROP_BY_ID[f.cropId] : null;
        var yUnits = f ? fieldYield(f) : 1;
        showFloatingHarvest(plot, crop, yUnits);
        crew.harvestField(fid);
      } else if (plot.classList.contains('plot--empty') && G.plantCropId) {
        touchedPlots.add(plotIdx);
        var pi = parseInt(plotIdx, 10);
        crew.plantCrop(G.plantCropId, pi);
      }
    }
  }

    /* Rich Hay Day Farmland SVG diorama with crop-specific foliage, fruits, tilled soil and visible upgrades */
  function farmFieldSVG(crop, f, pct) {
    var isRipe = f.ripe;
    var grown = Math.max(0.18, Math.min(1, pct / 100));
    var id = f.id;
    var lvl = f.level || 0;

    var svg = '<svg class="plot-farm-svg" viewBox="0 0 100 68" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">';
    svg += '<defs>';
    svg += '<linearGradient id="farmSoil' + id + '" x1="0" y1="0" x2="0" y2="1">';
    svg += '<stop offset="0%" stop-color="#4e3118"/>';
    svg += '<stop offset="50%" stop-color="#38210e"/>';
    svg += '<stop offset="100%" stop-color="#281608"/>';
    svg += '</linearGradient>';
    svg += '</defs>';

    // Soil bed
    svg += '<rect x="1" y="2" width="98" height="64" rx="6" fill="url(#farmSoil' + id + ')"/>';

    // Upgrade Stufe 2+: Rich nutrient-fertilised dark soil patches
    if (lvl >= 2) {
      svg += '<ellipse cx="28" cy="22" rx="14" ry="3" fill="#150802" opacity="0.6"/>';
      svg += '<ellipse cx="72" cy="37" rx="15" ry="3" fill="#150802" opacity="0.6"/>';
      svg += '<ellipse cx="44" cy="52" rx="16" ry="3" fill="#150802" opacity="0.6"/>';
    }

    // 3D Furrows (Ackerfurchen)
    for (var row = 0; row < 3; row++) {
      var fy = 20 + row * 15;
      svg += '<path d="M 4 ' + fy + ' Q 50 ' + (fy + 4) + ' 96 ' + fy + '" stroke="#1f0f04" stroke-width="3" fill="none" opacity="0.85"/>';
      svg += '<path d="M 4 ' + (fy - 1) + ' Q 50 ' + (fy + 3) + ' 96 ' + (fy - 1) + '" stroke="#5a381b" stroke-width="1.1" fill="none" opacity="0.6"/>';
    }

    // Upgrade Stufe 1+: Glistening irrigation water rills along the furrows
    if (lvl >= 1) {
      for (var wRow = 0; wRow < 3; wRow++) {
        var wy = 21 + wRow * 15;
        svg += '<path d="M 6 ' + wy + ' Q 50 ' + (wy + 4) + ' 94 ' + wy + '" stroke="#0288d1" stroke-width="2.2" fill="none" opacity="0.72" stroke-linecap="round"/>';
        svg += '<path d="M 7 ' + (wy - 0.6) + ' Q 50 ' + (wy + 3.4) + ' 93 ' + (wy - 0.6) + '" stroke="#81d4fa" stroke-width="0.8" fill="none" opacity="0.9" stroke-linecap="round" stroke-dasharray="10 5"/>';
      }
    }

    // Upgrade Stufe 2+: Bamboo / wooden plant support stakes (Rankstangen) behind foliage
    if (lvl >= 2) {
      var stakeCoords = [[24, 7, 26, 26], [48, 6, 50, 25], [72, 7, 74, 26], [36, 22, 38, 41], [60, 21, 62, 40]];
      for (var si = 0; si < stakeCoords.length; si++) {
        var sc = stakeCoords[si];
        svg += '<line x1="' + sc[0] + '" y1="' + sc[1] + '" x2="' + sc[2] + '" y2="' + sc[3] + '" stroke="#8d6e63" stroke-width="1.1" stroke-linecap="round"/>';
        svg += '<circle cx="' + sc[0] + '" cy="' + sc[1] + '" r="0.7" fill="#d7ccc8"/>';
      }
    }

    // Crops rendering based on type
    if (crop.id === 'kakao') {
      for (var r0 = 0; r0 < 3; r0++) {
        var cy0 = 16 + r0 * 15;
        for (var c0 = 0; c0 < 4; c0++) {
          var cx0 = 15 + c0 * 24;
          var leafH0 = 4 + grown * 8;
          svg += '<ellipse cx="' + (cx0 - 3) + '" cy="' + (cy0 - leafH0/2) + '" rx="' + (2.5 + grown * 3.5) + '" ry="' + (2 + grown * 2.5) + '" fill="#2e7d32" transform="rotate(-22 ' + (cx0 - 3) + ' ' + (cy0 - leafH0/2) + ')"/>';
          svg += '<ellipse cx="' + (cx0 + 3) + '" cy="' + (cy0 - leafH0/2) + '" rx="' + (2.5 + grown * 3.5) + '" ry="' + (2 + grown * 2.5) + '" fill="#388e3c" transform="rotate(22 ' + (cx0 + 3) + ' ' + (cy0 - leafH0/2) + ')"/>';
          if (grown > 0.6 || isRipe) {
            var podColor = isRipe ? '#b7410e' : '#a0522d';
            svg += '<path d="M ' + cx0 + ' ' + (cy0 - 2) + ' q -2.5 3.5 0 8 q 2.5 -4.5 0 -8" fill="' + podColor + '" stroke="#5c2606" stroke-width="0.7"/>';
            if (isRipe) svg += '<circle cx="' + (cx0 - 0.7) + '" cy="' + (cy0 + 1) + '" r="0.7" fill="#ffb74d"/>';
          }
        }
      }
    } else if (crop.id === 'kaffee') {
      for (var r1 = 0; r1 < 3; r1++) {
        var cy1 = 16 + r1 * 15;
        for (var c1 = 0; c1 < 5; c1++) {
          var cx1 = 12 + c1 * 19;
          var rSize1 = 2.5 + grown * 4.5;
          svg += '<circle cx="' + cx1 + '" cy="' + cy1 + '" r="' + rSize1 + '" fill="#1b5e20" opacity="0.95"/>';
          svg += '<circle cx="' + (cx1 + 2) + '" cy="' + (cy1 - 2) + '" r="' + (rSize1 * 0.75) + '" fill="#2e7d32" opacity="0.9"/>';
          if (grown > 0.5 || isRipe) {
            var red1 = isRipe ? '#d32f2f' : '#8bc34a';
            svg += '<circle cx="' + (cx1 - 2) + '" cy="' + (cy1 + 1) + '" r="1.5" fill="' + red1 + '"/>';
            svg += '<circle cx="' + (cx1 + 2) + '" cy="' + (cy1 + 2) + '" r="1.3" fill="' + (isRipe ? '#b71c1c' : '#7cb342') + '"/>';
            if (isRipe) {
              svg += '<circle cx="' + cx1 + '" cy="' + (cy1 - 1) + '" r="1.4" fill="#ff1744"/>';
              svg += '<circle cx="' + (cx1 - 0.4) + '" cy="' + (cy1 - 1.4) + '" r="0.5" fill="#fff"/>';
            }
          }
        }
      }
    } else if (crop.id === 'tabak') {
      for (var r2 = 0; r2 < 3; r2++) {
        var cy2 = 18 + r2 * 15;
        for (var c2 = 0; c2 < 4; c2++) {
          var cx2 = 16 + c2 * 23;
          var leafH2 = 4 + grown * 10;
          var tColor1 = isRipe ? '#9e9d24' : '#558b2f';
          var tColor2 = isRipe ? '#c0ca33' : '#689f38';
          svg += '<path d="M ' + cx2 + ' ' + (cy2 + 2) + ' Q ' + (cx2 - 5) + ' ' + (cy2 - leafH2/2) + ' ' + (cx2 - 7) + ' ' + (cy2 - leafH2) + ' Q ' + (cx2 - 1.5) + ' ' + (cy2 - leafH2/2) + ' ' + cx2 + ' ' + (cy2 + 2) + '" fill="' + tColor1 + '"/>';
          svg += '<path d="M ' + cx2 + ' ' + (cy2 + 2) + ' Q ' + (cx2 + 5) + ' ' + (cy2 - leafH2/2) + ' ' + (cx2 + 7) + ' ' + (cy2 - leafH2) + ' Q ' + (cx2 + 1.5) + ' ' + (cy2 - leafH2/2) + ' ' + cx2 + ' ' + (cy2 + 2) + '" fill="' + tColor2 + '"/>';
          svg += '<path d="M ' + cx2 + ' ' + (cy2 + 2) + ' Q ' + cx2 + ' ' + (cy2 - leafH2/2) + ' ' + cx2 + ' ' + (cy2 - leafH2 - 1.5) + '" stroke="' + (isRipe ? '#fbc02d' : '#8bc34a') + '" stroke-width="0.9" fill="none"/>';
        }
      }
    } else if (crop.id === 'tee') {
      for (var r3 = 0; r3 < 3; r3++) {
        var cy3 = 16 + r3 * 15;
        var wH3 = 3.5 + grown * 6;
        svg += '<ellipse cx="50" cy="' + cy3 + '" rx="44" ry="' + wH3 + '" fill="#2e7d32" opacity="0.9"/>';
        svg += '<ellipse cx="48" cy="' + (cy3 - 2) + '" rx="42" ry="' + (wH3 * 0.8) + '" fill="#388e3c" opacity="0.95"/>';
        if (grown > 0.4 || isRipe) {
          for (var c3 = 0; c3 < 6; c3++) {
            var tx3 = 16 + c3 * 14;
            svg += '<path d="M ' + tx3 + ' ' + (cy3 - 1) + ' q -2 -3.5 0 -6.5 q 2 3 0 6.5" fill="' + (isRipe ? '#aed581' : '#81c784') + '"/>';
            svg += '<path d="M ' + (tx3 + 2.5) + ' ' + (cy3 - 1) + ' q 2 -3.5 0 -6.5 q -2 3 0 6.5" fill="' + (isRipe ? '#c5e1a5' : '#a5d6a7') + '"/>';
          }
        }
      }
    } else {
      // Stoffe (Cotton)
      for (var r4 = 0; r4 < 3; r4++) {
        var cy4 = 16 + r4 * 15;
        for (var c4 = 0; c4 < 5; c4++) {
          var cx4 = 13 + c4 * 18;
          var plantH4 = 3.5 + grown * 8;
          svg += '<path d="M ' + cx4 + ' ' + cy4 + ' L ' + cx4 + ' ' + (cy4 - plantH4) + '" stroke="#4e342e" stroke-width="1.3"/>';
          svg += '<circle cx="' + (cx4 - 2.5) + '" cy="' + (cy4 - plantH4 * 0.6) + '" r="' + (1.2 + grown * 1.8) + '" fill="#33691e"/>';
          svg += '<circle cx="' + (cx4 + 2.5) + '" cy="' + (cy4 - plantH4 * 0.6) + '" r="' + (1.2 + grown * 1.8) + '" fill="#33691e"/>';
          if (grown > 0.6 || isRipe) {
            var bSize4 = isRipe ? 3.0 : 2.0;
            svg += '<circle cx="' + cx4 + '" cy="' + (cy4 - plantH4 - 1) + '" r="' + bSize4 + '" fill="#ffffff" stroke="#e0e0e0" stroke-width="0.5"/>';
            svg += '<circle cx="' + (cx4 - 1.2) + '" cy="' + (cy4 - plantH4) + '" r="' + (bSize4 * 0.75) + '" fill="#f5f5f5"/>';
            svg += '<circle cx="' + (cx4 + 1.2) + '" cy="' + (cy4 - plantH4) + '" r="' + (bSize4 * 0.75) + '" fill="#fafafa"/>';
          }
        }
      }
    }

    // Upgrade Stufe 1+: Rustic wooden water barrel & trough (corner gimmick)
    if (lvl >= 1) {
      svg += '<g class="field-upgrade-water">' +
        '<ellipse cx="6" cy="12.5" rx="3.5" ry="1.2" fill="#000" opacity="0.3"/>' +
        '<path d="M 3.2 6.5 Q 2.8 9.5 3.2 12.5 L 8.8 12.5 Q 9.2 9.5 8.8 6.5 Z" fill="#5d4037" stroke="#3e2723" stroke-width="0.5"/>' +
        '<path d="M 3 8.2 Q 6 8.9 9 8.2" stroke="#78909c" stroke-width="0.5" fill="none"/>' +
        '<path d="M 3.1 10.8 Q 6 11.5 8.9 10.8" stroke="#78909c" stroke-width="0.5" fill="none"/>' +
        '<ellipse cx="6" cy="6.5" rx="2.8" ry="1" fill="#29b6f6"/>' +
        '<ellipse cx="5.2" cy="6.3" rx="0.9" ry="0.4" fill="#e1f5fe"/>' +
        '<circle cx="9.2" cy="5.2" r="0.7" fill="#4fc3f7" opacity="0.9"/>' +
      '</g>';
    }

    // Upgrade Stufe 2+: Tied burlap fertiliser sack with leaf emblem
    if (lvl >= 2) {
      svg += '<g class="field-upgrade-fertiliser">' +
        '<ellipse cx="91.5" cy="63" rx="3.5" ry="1.2" fill="#000" opacity="0.35"/>' +
        '<path d="M 88.5 54.5 Q 87 58.5 88.5 62 Q 91.5 63 94.5 62 Q 96 58.5 94.5 54.5 Q 92.5 53.5 90.5 53.5 Z" fill="#d7ccc8" stroke="#8d6e63" stroke-width="0.5"/>' +
        '<path d="M 90 53.5 Q 91.5 52.5 93 53.5" stroke="#5d4037" stroke-width="0.7" fill="none"/>' +
        '<polygon points="89.5,52.5 91.5,54 93.5,52.5" fill="#bcaaa4"/>' +
        '<path d="M 91.5 57 Q 93 58.5 91.5 60.5 Q 90 58.5 91.5 57" fill="#4caf50"/>' +
      '</g>';
    }

    // Upgrade Stufe 3+: Colonial storage shed with red gabled roof, plank walls & harvest crates
    if (lvl >= 3) {
      svg += '<g class="field-upgrade-shed">' +
        '<rect x="79" y="14" width="18" height="2" rx="1" fill="#000" opacity="0.35"/>' +
        '<rect x="80" y="6" width="16" height="9" fill="#8d6e63" stroke="#4e342e" stroke-width="0.5" rx="0.5"/>' +
        '<line x1="80" y1="9" x2="96" y2="9" stroke="#5d4037" stroke-width="0.3"/>' +
        '<line x1="80" y1="12" x2="96" y2="12" stroke="#5d4037" stroke-width="0.3"/>' +
        '<rect x="85.5" y="8" width="5" height="7" rx="0.4" fill="#2d1b10"/>' +
        '<polygon points="79,6.5 88,1.5 97,6.5" fill="#c62828" stroke="#8e0000" stroke-width="0.6"/>' +
        '<polygon points="80,6.2 88,1.8 96,6.2" fill="#d32f2f"/>' +
        '<rect x="74" y="10" width="5" height="5" fill="#bcaaa4" stroke="#5d4037" stroke-width="0.4"/>' +
        '<line x1="74" y1="10" x2="79" y2="15" stroke="#795548" stroke-width="0.3"/>' +
        '<line x1="74" y1="15" x2="79" y2="10" stroke="#795548" stroke-width="0.3"/>' +
        '<rect x="75" y="6.5" width="4" height="4" fill="#a1887f" stroke="#5d4037" stroke-width="0.4"/>' +
        '<line x1="88" y1="1.5" x2="88" y2="-0.8" stroke="#ffd54f" stroke-width="0.5"/>' +
        '<polygon points="88,-0.8 90.5,-0.2 88,0.4" fill="#ffd54f"/>' +
      '</g>';
    }

    // Workers on the field
    var seen = Math.max(0, Math.min(f.workers, 4));
    var poses = [['stand', 'm1'], ['pick', 'f2'], ['stand', 'f3'], ['pick', 'm4']];
    for (var w = 0; w < seen; w++) {
      var pose = poses[w % poses.length];
      var kind = isRipe ? 'stand' : 'pick';
      var file = 'images/sprites/worker-' + kind + '-' + pose[1] + '.png';
      var px = 14 + w * 22;
      var delay = (w * 0.6).toFixed(1);
      svg += '<g class="field-worker" style="animation-delay:' + delay + 's">';
      svg += '<image href="' + file + '" x="' + px + '" y="16" width="20" height="38" preserveAspectRatio="xMidYMax meet"/>';
      svg += '</g>';
    }

    svg += '</svg>';
    return svg;
  }

  function farmEmptySoilSVG(lvl) {
    lvl = lvl || 0;
    var svg = '<svg class="plot-farm-svg" viewBox="0 0 100 68" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">' +
      '<defs>' +
        '<linearGradient id="emptySoilGrad" x1="0" y1="0" x2="0" y2="1">' +
          '<stop offset="0%" stop-color="#462b16"/>' +
          '<stop offset="50%" stop-color="#321d0d"/>' +
          '<stop offset="100%" stop-color="#241306"/>' +
        '</linearGradient>' +
      '</defs>' +
      '<rect x="1" y="2" width="98" height="64" rx="6" fill="url(#emptySoilGrad)"/>';

    if (lvl >= 2) {
      svg += '<ellipse cx="28" cy="22" rx="14" ry="3" fill="#150802" opacity="0.6"/>';
      svg += '<ellipse cx="72" cy="37" rx="15" ry="3" fill="#150802" opacity="0.6"/>';
      svg += '<ellipse cx="44" cy="52" rx="16" ry="3" fill="#150802" opacity="0.6"/>';
    }

    svg += '<path d="M 4 20 Q 50 24 96 20" stroke="#1d0e04" stroke-width="3" fill="none" opacity="0.8"/>' +
           '<path d="M 4 36 Q 50 40 96 36" stroke="#1d0e04" stroke-width="3" fill="none" opacity="0.8"/>' +
           '<path d="M 4 52 Q 50 56 96 52" stroke="#1d0e04" stroke-width="3" fill="none" opacity="0.8"/>';

    if (lvl >= 1) {
      for (var wRow = 0; wRow < 3; wRow++) {
        var wy = 21 + wRow * 15;
        svg += '<path d="M 6 ' + wy + ' Q 50 ' + (wy + 4) + ' 94 ' + wy + '" stroke="#0288d1" stroke-width="2.2" fill="none" opacity="0.72" stroke-linecap="round"/>';
        svg += '<path d="M 7 ' + (wy - 0.6) + ' Q 50 ' + (wy + 3.4) + ' 93 ' + (wy - 0.6) + '" stroke="#81d4fa" stroke-width="0.8" fill="none" opacity="0.9" stroke-linecap="round" stroke-dasharray="10 5"/>';
      }
      svg += '<g class="field-upgrade-water">' +
        '<ellipse cx="6" cy="12.5" rx="3.5" ry="1.2" fill="#000" opacity="0.3"/>' +
        '<path d="M 3.2 6.5 Q 2.8 9.5 3.2 12.5 L 8.8 12.5 Q 9.2 9.5 8.8 6.5 Z" fill="#5d4037" stroke="#3e2723" stroke-width="0.5"/>' +
        '<path d="M 3 8.2 Q 6 8.9 9 8.2" stroke="#78909c" stroke-width="0.5" fill="none"/>' +
        '<path d="M 3.1 10.8 Q 6 11.5 8.9 10.8" stroke="#78909c" stroke-width="0.5" fill="none"/>' +
        '<ellipse cx="6" cy="6.5" rx="2.8" ry="1" fill="#29b6f6"/>' +
        '<ellipse cx="5.2" cy="6.3" rx="0.9" ry="0.4" fill="#e1f5fe"/>' +
        '<circle cx="9.2" cy="5.2" r="0.7" fill="#4fc3f7" opacity="0.9"/>' +
      '</g>';
    }

    if (lvl >= 2) {
      var stakeCoords = [[24, 7, 26, 26], [48, 6, 50, 25], [72, 7, 74, 26], [36, 22, 38, 41], [60, 21, 62, 40]];
      for (var si = 0; si < stakeCoords.length; si++) {
        var sc = stakeCoords[si];
        svg += '<line x1="' + sc[0] + '" y1="' + sc[1] + '" x2="' + sc[2] + '" y2="' + sc[3] + '" stroke="#8d6e63" stroke-width="1.1" stroke-linecap="round"/>';
        svg += '<circle cx="' + sc[0] + '" cy="' + sc[1] + '" r="0.7" fill="#d7ccc8"/>';
      }
      svg += '<g class="field-upgrade-fertiliser">' +
        '<ellipse cx="91.5" cy="63" rx="3.5" ry="1.2" fill="#000" opacity="0.35"/>' +
        '<path d="M 88.5 54.5 Q 87 58.5 88.5 62 Q 91.5 63 94.5 62 Q 96 58.5 94.5 54.5 Q 92.5 53.5 90.5 53.5 Z" fill="#d7ccc8" stroke="#8d6e63" stroke-width="0.5"/>' +
        '<path d="M 90 53.5 Q 91.5 52.5 93 53.5" stroke="#5d4037" stroke-width="0.7" fill="none"/>' +
        '<polygon points="89.5,52.5 91.5,54 93.5,52.5" fill="#bcaaa4"/>' +
        '<path d="M 91.5 57 Q 93 58.5 91.5 60.5 Q 90 58.5 91.5 57" fill="#4caf50"/>' +
      '</g>';
    }

    if (lvl >= 3) {
      svg += '<g class="field-upgrade-shed">' +
        '<rect x="79" y="14" width="18" height="2" rx="1" fill="#000" opacity="0.35"/>' +
        '<rect x="80" y="6" width="16" height="9" fill="#8d6e63" stroke="#4e342e" stroke-width="0.5" rx="0.5"/>' +
        '<line x1="80" y1="9" x2="96" y2="9" stroke="#5d4037" stroke-width="0.3"/>' +
        '<line x1="80" y1="12" x2="96" y2="12" stroke="#5d4037" stroke-width="0.3"/>' +
        '<rect x="85.5" y="8" width="5" height="7" rx="0.4" fill="#2d1b10"/>' +
        '<polygon points="79,6.5 88,1.5 97,6.5" fill="#c62828" stroke="#8e0000" stroke-width="0.6"/>' +
        '<polygon points="80,6.2 88,1.8 96,6.2" fill="#d32f2f"/>' +
        '<rect x="74" y="10" width="5" height="5" fill="#bcaaa4" stroke="#5d4037" stroke-width="0.4"/>' +
        '<line x1="74" y1="10" x2="79" y2="15" stroke="#795548" stroke-width="0.3"/>' +
        '<line x1="74" y1="15" x2="79" y2="10" stroke="#795548" stroke-width="0.3"/>' +
        '<rect x="75" y="6.5" width="4" height="4" fill="#a1887f" stroke="#5d4037" stroke-width="0.4"/>' +
        '<line x1="88" y1="1.5" x2="88" y2="-0.8" stroke="#ffd54f" stroke-width="0.5"/>' +
        '<polygon points="88,-0.8 90.5,-0.2 88,0.4" fill="#ffd54f"/>' +
      '</g>';
    }

    svg += '</svg>';
    return svg;
  }

  function colonyPlotHTML(i) {
    var colony = COLONY_BY_ID[G.colonyId];
    if (!colony) return '';
    var f = plotField(i);
    var p = crew.ownedPlot ? crew.ownedPlot(G.colonyId, i) : null;
    var german = window.ArtRaceLanguage && window.ArtRaceLanguage.get() === 'de';

    if (f) {
      var crop = CROP_BY_ID[f.cropId];
      var pct = fieldProgressPct(f);
      var isRipe = f.ripe;
      var selected = G.selectedFieldId === f.id ? ' selected' : '';
      if (crew.multiSelect.ids[f.id]) selected += ' multi';

      var cropEmoji = { kakao: '🍫', kaffee: '☕', tabak: '🍂', tee: '🍵', stoffe: '🧵' }[crop.id] || '🌱';
      var daysLeft = fieldDaysLeft(f);
      var statusText = isRipe ? (german ? 'REIF!' : 'RIPE!') : (daysLeft + (german ? ' Tage' : 'd'));
      var yieldUnits = fieldYield(f);

      var pips = '';
      for (var l = 0; l < f.level; l++) {
        var starTitle = (german ? 'Stufe ' : 'Level ') + (l + 1) + ': ' +
          (l === 0 ? (german ? 'Bewässerung' : 'Irrigation') :
           l === 1 ? (german ? 'Düngung' : 'Fertiliser') :
                     (german ? 'Lagerschuppen' : 'Storage shed'));
        pips += '<span class="plot-level-star lvl-' + (l + 1) + '" title="' + starTitle + '">★</span>';
      }

      var lvlTag = '';
      if (f.level === 1) {
        lvlTag = '<span class="plot-lvl-badge lvl-1" title="' + (german ? 'Bewässerung aktiv (+15% Tempo, +1 Ertrag)' : 'Irrigation active') + '">💧 1</span>';
      } else if (f.level === 2) {
        lvlTag = '<span class="plot-lvl-badge lvl-2" title="' + (german ? 'Düngung aktiv (+30% Tempo, +2 Ertrag)' : 'Fertilised') + '">🌱 2</span>';
      } else if (f.level === 3) {
        lvlTag = '<span class="plot-lvl-badge lvl-3" title="' + (german ? 'Lagerschuppen MAX (+45% Tempo, +3 Ertrag)' : 'Storage shed MAX') + '">🏡 3</span>';
      }

      var isAuto = crew.fieldAutoOn(f);
      var lvlClass = f.level ? ' plot--level-' + f.level : '';

      return '<button type="button" class="plot plot--planted' + (isRipe ? ' ripe' : '') + lvlClass + selected + '"' +
        ' data-plot="' + i + '" data-field="' + f.id + '"' +
        (isRipe ? ' data-colony="harvest" title="' + (german ? 'Tippen zum Ernten!' : 'Tap to harvest!') + '"' : ' data-colony="select"') + '>' +
        '<div class="plot-farm-head">' +
          '<div class="plot-farm-head-left">' +
            '<span class="plot-crop-tag">' + cropEmoji + ' ' + h(crop.label) + '</span>' +
            lvlTag +
          '</div>' +
          '<div class="plot-farm-head-right">' +
            (isAuto ? '<span class="plot-auto-badge" title="' + (german ? 'Automatik aktiv' : 'Auto active') + '">⚡</span>' : '') +
            (f.workers > 0 ? '<span class="plot-worker-pill">👤 ' + f.workers + '</span>' : '') +
          '</div>' +
        '</div>' +
        (isRipe ? '<div class="plot-sickle-badge">🌾 <span>' + (german ? 'ERNTEN' : 'HARVEST') + '</span></div>' : '') +
        (window.PlantationArt && window.PlantationArt.enabled(G.colonyId) ?
          window.PlantationArt.markup(crop.id, pct, f.level, isRipe, f.workers, i) : farmFieldSVG(crop, f, pct)) +
        '<div class="plot-farm-foot">' +
          '<div class="field-progress"><i style="width:' + pct + '%"></i></div>' +
          '<div class="plot-foot-bar">' +
            '<span class="plot-status-label">' + statusText + '</span>' +
            '<span class="plot-yield-label">+' + yieldUnits + '</span>' +
            (pips ? '<span class="plot-pips-group">' + pips + '</span>' : '') +
          '</div>' +
        '</div>' +
      '</button>';
    }

    var emptyLvl = (p && p.level) ? p.level : 0;
    var emptyLvlClass = emptyLvl ? ' plot--level-' + emptyLvl : '';
    var armedCrop = G.plantCropId ? CROP_BY_ID[G.plantCropId] : null;
    var armedEmoji = armedCrop ? ({ kakao: '🍫', kaffee: '☕', tabak: '🍂', tee: '🍵', stoffe: '🧵' }[armedCrop.id] || '🌱') : '🌱';
    var plantLabel = armedCrop ? (german ? 'Säen: ' + armedCrop.label : 'Plant ' + armedCrop.label) : (german ? 'Freie Parzelle' : 'Free plot');
    var costVal = armedCrop ? (plotPriceFor(armedCrop) + armedCrop.cost) : 0;
    var costText = costVal ? A.money(costVal) : '';

    var emptyPips = '';
    for (var el = 0; el < emptyLvl; el++) {
      var emptyStarTitle = (german ? 'Stufe ' : 'Level ') + (el + 1);
      emptyPips += '<span class="plot-level-star lvl-' + (el + 1) + '" title="' + emptyStarTitle + '">★</span>';
    }

    return '<button type="button" class="plot plot--empty' + emptyLvlClass + (armedCrop ? ' can-plant' : '') + '"' +
      ' data-colony="plant-at" data-plot="' + i + '" data-empty="1"' +
      ' title="' + (armedCrop ? (german ? 'Tippen zum Säen von ' + armedCrop.label : 'Tap to sow ' + armedCrop.label) : '') + '">' +
      (window.PlantationArt && window.PlantationArt.enabled(G.colonyId) ?
        window.PlantationArt.markup('empty', 0, emptyLvl, false, 0, i) : farmEmptySoilSVG(emptyLvl)) +
      '<div class="plot-empty-overlay">' +
        '<span class="plot-empty-icon">' + (armedCrop ? armedEmoji : '+') + '</span>' +
        '<span class="plot-empty-title">' + plantLabel + '</span>' +
        (costText ? '<span class="plot-empty-cost">' + costText + '</span>' : '') +
        (emptyPips ? '<div class="plot-pips-group empty-pips">' + emptyPips + '</div>' : '') +
      '</div>' +
    '</button>';
  }

  /* One persistent toolbar: selection, automation, workforce and upgrades united. */
  function colonyMultiBarHTML() {
    var ids = crew.multiSelectIds();
    var n = ids.length;
    var fields = colonyFields();
    var total = fields.length;
    var autoTotal = fields.filter(function(x) { return crew.fieldAutoOn(x); }).length;
    var autoSelected = ids.filter(function(id) { return crew.fieldAutoOn(fieldById(id)); }).length;

    var hired = colonyHired();
    var assigned = colonyAssigned();
    var idle = colonyIdle();
    var maxed = hired >= MAX_COLONY_WORKERS;
    var afford = G.cash >= WORKER_HIRE_COST;

    var selectedFields = ids.map(fieldById).filter(Boolean);
    var sameLevel = selectedFields.length > 0 && selectedFields.every(function(f) { return f.level === selectedFields[0].level; });
    var next = sameLevel ? UPGRADES[selectedFields[0].level] : null;
    var totalCost = next ? next.cost * selectedFields.length : 0;
    var german = window.ArtRaceLanguage && window.ArtRaceLanguage.get() === 'de';

    var workersTitle = german ? '👥 Arbeitskräfte' : '👥 Workers';
    var workersStat = german
      ? ('<b>' + hired + '</b> angestellt · <b>' + assigned + '</b> aktiv · <b>' + idle + '</b> frei')
      : ('<b>' + hired + '</b> hired · <b>' + assigned + '</b> active · <b>' + idle + '</b> idle');
    var hireBtn = (german ? '+ Einstellen · ' : '+ Hire · ') + A.money(WORKER_HIRE_COST);

    var countText = n > 0
      ? (n + '/' + total + ' ' + (german ? 'ausgewählt' : 'selected'))
      : (total + ' ' + (german ? 'Felder gesamt' : 'total plots'));
    var autoBadge = '🌱 ' + autoTotal + '/' + total + ' ' + (german ? 'automatisiert' : 'automated');

    var selectAllText = german ? 'Alle auswählen' : 'Select all';
    var selectClearText = german ? 'Auswahl aufheben' : 'Clear';
    var autoOnText = german ? 'Automatik AN' : 'Auto on';
    var autoOffText = german ? 'Automatik AUS' : 'Auto off';

    var upgradeText = german
      ? (selectedFields.length > 1 ? selectedFields.length + ' Felder verbessern' : 'Feld verbessern')
      : (selectedFields.length > 1 ? 'Upgrade ' + selectedFields.length + ' fields' : 'Upgrade field');
    var upgradeStage = next ? (german ? ({ 'Irrigation': 'Bewässerung', 'Fertiliser': 'Düngung', 'Storage shed': 'Lagerschuppen' }[next.label] || next.label) : next.label) : '';
    var upgradeLabel = next
      ? '<span class="colony-upgrade-main">' + h(upgradeText) + '</span><span class="colony-upgrade-meta">' + h(upgradeStage) + ' · ' + A.money(totalCost) + '</span>'
      : (selectedFields.length && !sameLevel
          ? (german ? 'Felder gleicher Stufe wählen' : 'Select same-level fields')
          : (german ? 'Keine Verbesserung möglich' : 'No upgrade available'));

    /* If fields are selected, Automatik buttons affect selected fields (auto-bulk).
       If no fields are selected, Automatik buttons affect all fields (auto-all). */
    var autoAction = n > 0 ? 'auto-bulk' : 'auto-all';
    var canAutoOn = total > 0 && (n > 0 ? (autoSelected < n) : (autoTotal < total));
    var canAutoOff = total > 0 && (n > 0 ? (autoSelected > 0) : (autoTotal > 0));

    return '<div class="colony-multi" role="group" aria-label="Field selection, automation and workforce">' +
      '<div class="colony-multi-workers-bar">' +
        '<div class="colony-multi-workers-stats">' +
          '<span class="colony-multi-workers-title">' + workersTitle + '</span>' +
          '<span class="colony-multi-workers-counts">' + workersStat + '</span>' +
        '</div>' +
        '<button class="btn buy colony-multi-hire-btn" type="button" data-colony="hire"' + ((!maxed && afford) ? '' : ' disabled') + '>' + hireBtn + '</button>' +
      '</div>' +
      '<div class="colony-multi-status-bar">' +
        '<span class="colony-multi-count" aria-live="polite">' + countText + '</span>' +
        '<span class="colony-multi-auto-badge">' + autoBadge + '</span>' +
      '</div>' +
      '<div class="colony-multi-btns">' +
        '<button class="btn ghost" type="button" data-colony="select-all"' + (!total || n === total ? ' disabled' : '') + '>' + selectAllText + '</button>' +
        '<button class="btn ghost" type="button" data-colony="select-clear"' + (!n ? ' disabled' : '') + '>' + selectClearText + '</button>' +
        '<button class="btn primary" type="button" data-colony="' + autoAction + '" data-on="1"' + (canAutoOn ? '' : ' disabled') + '>' + autoOnText + '</button>' +
        '<button class="btn ghost" type="button" data-colony="' + autoAction + '" data-on="0"' + (canAutoOff ? '' : ' disabled') + '>' + autoOffText + '</button>' +
      '</div>' +
      '<button class="btn go colony-multi-upgrade-btn" type="button" data-colony="upgrade-bulk"' + (!next || G.cash < totalCost ? ' disabled' : '') + '>' + upgradeLabel + '</button>' +
      '</div>';
  }

  function colonyInspectorHTML() {
    var f = G.selectedFieldId ? fieldById(G.selectedFieldId) : null;
    var selectedCount = crew.multiSelectIds().length;
    if (!f) {
      if (selectedCount > 1) {
        return '<h3 class="colony-panel-title">Multiple fields (' + selectedCount + ')</h3>' + colonyWarehouseHTML();
      }
      return colonyWarehouseHTML();
    }
    var crop = CROP_BY_ID[f.cropId];
    var next = UPGRADES[f.level];
    var idle = colonyIdle();
    var html = '<h3 class="colony-panel-title">' + h(crop.label) + ' field</h3>' +
      '<div class="colony-field-head">' + cropThumb(crop, 'crop-thumb--card') +
        '<div><span class="colony-field-title">' + h(crop.label) + '</span>' +
        '<span class="colony-field-sub">plot ' + (f.plotIndex + 1) + ' · planted day ' + f.plantedDay + '</span></div></div>' +
      '<span class="field-progress"><i style="width:' + fieldProgressPct(f) + '%"></i></span>' +
      '<span class="colony-field-state">' + (f.ripe ? 'Ripe — ready to harvest' : fieldDaysLeft(f) + ' day(s) left · +' + Math.round(fieldGrowthRate(f) * 100) + '% growth/day') + '</span>' +
      '<span class="colony-field-yield">Harvest ' + fieldYield(f) + ' unit(s) · ' + f.workers + ' worker(s) · level ' + f.level + '</span>' +
      '<div class="colony-controls">' +
      '<div class="colony-controls-row">' +
      (f.ripe ? '<button class="btn buy" data-colony="harvest" data-field="' + f.id + '">Harvest ' + fieldYield(f) + ' unit(s)</button>' : '') +
      (next
        ? '<button class="btn go" data-colony="upgrade" data-field="' + f.id + '"' + (G.cash >= next.cost ? '' : ' disabled') + '>' + h(next.label) + ' · ' + A.money(next.cost) + '</button>'
        : '<button class="btn" disabled>Fully upgraded</button>') +
      '</div>' +
      '<div class="colony-controls-row">' +
      '<button class="btn" data-colony="assign" data-field="' + f.id + '"' + ((idle > 0 && f.workers < MAX_FIELD_WORKERS) ? '' : ' disabled') + '>+1 worker</button>' +
      '<button class="btn ghost" data-colony="unassign" data-field="' + f.id + '"' + (f.workers > 0 ? '' : ' disabled') + '>-1 worker</button>' +
      '</div>' +
      '</div>';
    return html + colonyWarehouseHTML();
  }

  /* ---------- handel: consign the harvest -------------------------------- *
   * Three exchanges buy colonial produce — London, New York and Tokio — and
   * each pays a different rate per crop. A shipment leaves the quay here and
   * arrives a crossing later; the standing order ("ship automatically")
   * keeps sending whatever the fields deliver, so a plantation earns while
   * the player is hunting pictures in Europe.
   * ---------------------------------------------------------------------- */
  function colonyTradeHTML() {
    var colony = COLONY_BY_ID[G.colonyId];
    if (!colony) return '';
    var stock = crew.colonyStock();
    var order = crew.shipOf(colony.id) || { on: false, hubId: 'london', autoSell: true };
    var hub = TRADE_HUB_IDS[order.hubId] ? order.hubId : 'london';
    var days = crew.shipDays(colony.id, hub);
    var onQuay = crew.colonyUnits();

    var hubBtns = crew.hubIds().map(function (id) {
      return '<button type="button" class="hub-btn' + (id === hub ? ' is-active' : '') + '"' +
        ' data-colony="ship-hub" data-hub="' + id + '">' + h(hubName(id)) + '</button>';
    }).join('');

    var rows = CROPS.map(function (c) {
      var units = stock[c.id] || 0;
      var price = cropPrice(c, hub);
      var previousPrice = cropPriceOnDay(c,hub,G.day-1);
      var change = previousPrice ? (price/previousPrice-1)*100 : 0;
      var trend = '<small class="crop-market-change '+(change>0.05?'gain':change<-.05?'loss':'')+'">'+(change>=0?'+':'')+change.toFixed(1)+'% '+(window.ArtRaceLanguage&&window.ArtRaceLanguage.get()==='de'?'seit gestern':'vs yesterday')+'</small>';
      var soon = (G.shipments || []).filter(function (s) {
        return s.colonyId === colony.id && s.cropId === c.id;
      }).reduce(function (n, s) { return n + s.units; }, 0);
      var can = units > 0;
      return '<div class="trade-row' + (can ? '' : ' is-empty') + '">' +
        '<div class="trade-goods">' + cropThumb(c) +
          '<span><b>' + h(c.label) + '</b> <span class="trade-stock">' +
          (soon ? soon + ' in transit' : ' ashore') + '</span></span></div>' +
        '<span class="trade-price">' + units + ' → ' + A.money(price) + trend + '</span>' +
        '<span class="trade-btns">' +
          '<button class="btn" type="button" data-colony="ship" data-crop="' + c.id + '"' +
            ' data-hub="' + hub + '" data-units="1"' + (can ? '' : ' disabled') + '>1</button>' +
          '<button class="btn buy" type="button" data-colony="ship" data-crop="' + c.id + '"' +
            ' data-hub="' + hub + '" data-units="' + units + '"' + (can ? '' : ' disabled') + '>All</button>' +
        '</span></div>';
    }).join('');

    var ships = (G.shipments || []).filter(function (s) { return s.colonyId === colony.id; });
    var shipLines = ships.length ? ships.map(function (s) {
      var c = CROP_BY_ID[s.cropId];
      return '<div class="ship-row"><b>' + s.units + '× ' + h(c ? c.label : s.cropId) + '</b> → ' +
        h(hubName(s.hubId)) + ' · ' + (s.autoSell ? 'Sold on arrival' : 'Stored') +
        '<small>Day ' + s.dueDay + ' (' + Math.max(0, s.dueDay - G.day) + 'd)</small>' +
        '<button class="link-btn" type="button" data-colony="ship-clear" data-crop="' + s.cropId + '">cancel</button></div>';
    }).join('') : '<div class="ship-row is-empty">No ship at sea.</div>';

    return colonyWarehouseHTML() + '<h3 class="colony-warehouse-title">Ship the harvest</h3>' +
      '<div class="trade-head">' +
        '<span class="trade-head-meta">Ashore: <b>' + onQuay + '</b> crate(s) · freight ' +
          A.money(crew.SHIP_FEE_PER_CRATE) + '/crate · crossing ' + days + ' day(s) to ' +
          h(hubName(hub)) + '</span>' +
      '</div>' +
      '<div class="trade-hubs">' + hubBtns + '</div>' +
      '<div class="trade-table">' +
        '<div class="trade-row trade-row--head"><span>Goods · ashore · exchange pays</span>' +
          '<span>Loading</span></div>' +
        rows + '</div>' +
      '<div class="trade-auto">' +
        '<button class="btn trade-auto-btn ' + (order.on ? 'is-on' : '') + '" type="button" data-colony="ship-auto">' +
          (order.on ? '✓ Auto-shipping on' : 'Ship automatically') + '</button>' +
        '<span class="colony-note">' + (order.on
          ? 'Every harvest sails for ' + h(hubName(hub)) + ' on its own and is sold there.'
          : 'Harvest waits on the quay until you ship it.') + '</span>' +
      '</div>' +
      '<h4 class="colony-warehouse-title">At sea</h4>' +
      '<div class="ship-list">' + shipLines + '</div>';
  }

  function colonyWarehouseHTML() {
    /* The trade tab displays stock from the currently visited colony, not G.goods
       (the older aggregate inventory used by the deleted Store tab). */
    var stock=crew.colonyStock();
    var ids=CROPS.map(function(c){return c.id;}).filter(function(id){return stock[id]>0;});
    var count=crew.colonyUnits();
    var head='<h4 class="colony-warehouse-title">Warehouse · '+count+' crate(s) ashore</h4>';
    if (!ids.length) return head;
    return head+ids.map(function(id){
      var crop=CROP_BY_ID[id];
      return '<div class="colony-warehouse-row">'+cropThumb(crop)+
        '<span>'+h(crop.label)+'</span><b>'+stock[id]+' crate(s)</b></div>';
    }).join('');
  }

  /* ---------- borrowed by the other app-*.js modules ---------------------- */
  A.colonies = window.ArtRaceColonies = {
    CROPS: CROPS, CROP_BY_ID: CROP_BY_ID, COLONIES: COLONIES, COLONY_BY_ID: COLONY_BY_ID,
    COLONY_CROP_IDS: COLONY_CROP_IDS, colonyAllowsCrop: colonyAllowsCrop,
    TRADE_HUB_IDS: TRADE_HUB_IDS, TRADE_HUB_MULT: TRADE_HUB_MULT,
    cropPrice: cropPrice, cropPriceOnDay: cropPriceOnDay, cropThumb: cropThumb, hash2: hash2,
    sailToColony: sailToColony, sailBack: sailBack, openColony: openColony,
    travelDestinations: travelDestinations, colonyDestinations: colonyDestinations, departFromColony: departFromColony,
    colonyTravelRowsHTML: colonyTravelRowsHTML, openColonyTravel: openColonyTravel,
    bindDestHover: bindDestHover,
    /* the colony's own quay and standing orders (owned by app-crew.js, which
       loads first; these are the live functions, read at call time) */
    colonyStock: function () { return crew.colonyStock(); },
    colonyUnits: function () { return crew.colonyUnits(); },
    shipOf: function (id) { return crew.shipOf(id); },
    fieldAutoOn: function (f) { return crew.fieldAutoOn(f); },
    hubName: hubName, hubIds: hubIds, shipDays: shipDays,
    renderColony: renderColony
  };

  function hubIds() { return Object.keys(TRADE_HUB_IDS); }
  function hubName(id) {
    var city = null;
    A.cities.forEach(function (c) { if (c.id === id) city = c; });
    return city ? city.name : (id === 'tokio' ? 'Tokio' : id);
  }
  function shipDays(colonyId, hubId) {
    var from = COLONY_BY_ID[colonyId];
    var to = null;
    A.cities.forEach(function (c) { if (c.id === hubId) to = c; });
    if (!from || !to) return 4;
    try { return Math.max(4, Math.round(A.ticketDays(from, to))); } catch (e) { return 4; }
  }
})();
