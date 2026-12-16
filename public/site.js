/*
  KKTC Karavan, site.js: yalniz asamali gelistirme. JS kapaliyken sepet, siparis ve formlar duz POST ile calisir.
  - harici dosya, satir ici betik yok (CSP); sunucu verisi yalniz textContent ile yazilir, yalniz textContent
  - sepete ekle: fetch POST /sepet/ekle (Accept: application/json) -> {ok, cartCount, message}
  - sepet sayaci, canli bolge bildirimi, adet secici, teslimata bagli adres alanlari, cift gonderim kilidi
  Hareket: yalniz CSS siniflari (is-bump, is-on, data-state); sure ve egri site.css'te.
*/
document.documentElement.classList.add('js');

(function () {
  'use strict';

  var live = null, sayTimer = 0;
  function say(text) {
    live = live || document.querySelector('[data-live]');
    if (!live) return;
    live.textContent = '';
    // ayni metin art arda gelirse okuyucu yine okusun diye bir kare bekle; eski zamanlayici iptal: son metin kazanir
    window.clearTimeout(sayTimer);
    sayTimer = window.setTimeout(function () { live.textContent = text; }, 30);
  }

  function setCount(n) {
    var count = Number(n);
    if (!isFinite(count) || count < 0) return;
    document.querySelectorAll('[data-cart-count]').forEach(function (el) {
      el.textContent = String(count);
      el.hidden = count === 0;
      var link = el.closest('a');   // basligin sepet baglantisi: ad sayiyla birlikte guncellenir
      if (link) { if (count > 0) link.setAttribute('aria-label', 'Sepet: ' + count + ' ürün'); else link.removeAttribute('aria-label'); }
      window.clearTimeout(el._bumpTimer);
      el.classList.remove('is-bump');
      void el.offsetWidth;                       // gecisi bastan baslat (kesilebilir)
      el.classList.add('is-bump');
      el._bumpTimer = window.setTimeout(function () { el.classList.remove('is-bump'); }, 140);
    });
  }

  /* ---- adet secici: - ve + dugmeleri JS ile eklenir; yoksa duz sayi alani kalir ---- */
  function initSteppers() {
    document.querySelectorAll('.stepper').forEach(function (box) {
      var input = box.querySelector('input');
      if (!input || box.dataset.ready) return;
      box.dataset.ready = '1';
      var min = Number(input.dataset.min || 1), max = Number(input.dataset.max || 20);
      function read() { var v = parseInt(input.value, 10); return isFinite(v) ? v : min; }
      function write(v) {
        v = Math.max(min, Math.min(max, v));
        input.value = String(v);
        dec.disabled = v <= min; inc.disabled = v >= max;
      }
      // dugme adlari alanin aria-label'indan ("Adet: <ad>" -> "Adedi azalt: <ad>")
      var who = (input.getAttribute('aria-label') || '').replace(/^Adet\s*:?\s*/i, '').trim();
      var suffix = who ? ': ' + who : '';
      var dec = document.createElement('button'); dec.type = 'button'; dec.className = 'stepper__btn';
      dec.setAttribute('aria-label', 'Adedi azalt' + suffix); dec.textContent = '−';
      var inc = document.createElement('button'); inc.type = 'button'; inc.className = 'stepper__btn';
      inc.setAttribute('aria-label', 'Adedi artır' + suffix); inc.textContent = '+';
      box.insertBefore(dec, input); box.appendChild(inc);
      dec.addEventListener('click', function () { write(read() - 1); say('Adet: ' + read()); });
      inc.addEventListener('click', function () { write(read() + 1); say('Adet: ' + read()); });
      input.addEventListener('change', function () { write(read()); });
      write(read());
    });
  }

  /* ---- sepete ekle ---- */
  function initAdd() {
    document.querySelectorAll('form[data-add]').forEach(function (form) {
      var busy = false, timer = 0;
      var btn = form.querySelector('[type="submit"]');
      var msg = form.parentElement && form.parentElement.querySelector('.addmsg');
      var label = '', lab = null, swapTimer = 0, msgTimer = 0, wipeTimer = 0;
      if (btn) {
        // yalniz dugmenin kendi metni; aria-label ve gorunmez alt ogeler (sr-only) oldugu gibi kalir
        var own = [].filter.call(btn.childNodes, function (n) { return n.nodeType === 3; });
        label = own.map(function (n) { return n.nodeValue; }).join('').replace(/\s+/g, ' ').trim() || 'Sepete ekle';
        own.forEach(function (n) { btn.removeChild(n); });
        lab = document.createElement('span'); lab.className = 'btn__label'; lab.textContent = label; btn.insertBefore(lab, btn.firstChild);
        // uzun etiketin genisligi ayrilir: dugme etiket degisince yeniden dizilmez (gorunmez ::after, ayni grid hucresi)
        lab.setAttribute('data-w', label.length >= 'Sepete eklendi'.length ? label : 'Sepete eklendi');
      }
      // etiket degisimi: kisa bir bulaniklikla iki durum tek donusum gibi okunur (emil-design-eng)
      function setLabel(text) {
        if (!lab) return;
        window.clearTimeout(swapTimer);               // eski donusum geri yazmasin
        if (lab.textContent === text && !lab.classList.contains('is-swap')) return;
        lab.classList.add('is-swap');
        swapTimer = window.setTimeout(function () { lab.textContent = text; lab.classList.remove('is-swap'); }, 110);
      }
      // soluk bitince (CSS cikisi 120 ms) metin bosaltilir: erisilebilirlik agacinda eski satir kalmasin
      function clearMsg() {
        window.clearTimeout(msgTimer); window.clearTimeout(wipeTimer);
        if (!msg) return;
        msg.classList.remove('is-on');
        wipeTimer = window.setTimeout(function () { msg.textContent = ''; }, 160);
      }
      form.addEventListener('submit', function (e) {
        if (!window.fetch || !window.FormData || !window.URLSearchParams) return;   // eski tarayici: duz POST
        e.preventDefault();
        if (busy) return;
        busy = true;
        clearMsg();
        if (btn) { btn.dataset.state = 'busy'; btn.setAttribute('aria-disabled', 'true'); }
        var body = new URLSearchParams(new FormData(form));
        fetch(form.getAttribute('action'), {
          method: 'POST', credentials: 'same-origin',
          headers: { 'Accept': 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
          body: body
        }).then(function (res) {
          var type = res.headers.get('content-type') || '';
          if (type.indexOf('application/json') === -1) throw new Error('not-json');
          return res.json();
        }).then(function (data) {
          busy = false;
          if (btn) { btn.removeAttribute('aria-disabled'); }
          var text = typeof data.message === 'string' ? data.message : '';
          if (data && data.ok) {
            setCount(data.cartCount);
            if (btn) { btn.dataset.state = 'done'; setLabel('Sepete eklendi'); }
            window.clearTimeout(timer);
            timer = window.setTimeout(function () { if (btn) { delete btn.dataset.state; setLabel(label); } clearMsg(); }, 1600);
          } else {
            window.clearTimeout(timer);
            if (btn) { delete btn.dataset.state; }
            msgTimer = window.setTimeout(clearMsg, 4000);   // hata iletisi de sonsuza kadar kalmaz
          }
          if (msg) { window.clearTimeout(wipeTimer); msg.textContent = text; msg.classList.add('is-on'); }
          say(text);
        }).catch(function () {
          // ag ya da beklenmeyen yanit: istek sunucuya ulasmis olabilir, ayni POST'u tekrar gonderme (cift ekleme);
          // dugmeyi sifirla, GET ile sepete git: sunucunun gercekte tuttugunu gosterir
          busy = false;
          window.clearTimeout(timer);
          if (btn) { btn.removeAttribute('aria-disabled'); delete btn.dataset.state; }
          location.assign('/sepet');
        });
      });
    });
  }

  /* ---- teslimata bagli alanlar: adres yalniz adrese teslimde; odeme secenekleri esleme izin listesine gore ---- */
  function initDelivery() {
    var form = document.querySelector('form[data-checkout]');
    if (!form) return;
    var radios = form.querySelectorAll('input[name="delivery"]');
    var block = form.querySelector('[data-delivery-fields]');
    var pays = form.querySelectorAll('input[name="payment"]');
    var allowed = { magazadan: ['havale', 'magazada'], adrese: ['havale', 'kapida'] };
    var sum = document.querySelector('[data-sum]');
    var outDel = sum && sum.querySelector('[data-sum-delivery]');
    var outTot = sum && sum.querySelector('[data-sum-total]');
    var town = form.querySelector('select[name="town"]');
    // sunucunun yazdigi bicim: "₺1.450"; kurus varsa iki hane
    function money(minor) {
      var v = minor / 100, frac = minor % 100 !== 0 ? 2 : 0;
      return '₺' + v.toLocaleString('tr-TR', { minimumFractionDigits: frac, maximumFractionDigits: 2 });
    }
    function updateSummary(d) {
      if (!sum || !outDel || !outTot) return;
      var sub = parseInt(sum.dataset.subtotalMinor, 10);
      if (!isFinite(sub)) return;
      var fee = null;
      if (d === 'magazadan') {
        var pick = form.querySelector('input[name="delivery"][value="magazadan"]');
        fee = pick && pick.dataset.feeMinor !== undefined ? parseInt(pick.dataset.feeMinor, 10) : 0;
      } else if (d === 'adrese' && town && town.value) {
        var opt = town.options[town.selectedIndex];
        var f = opt && opt.dataset.feeMinor !== undefined ? parseInt(opt.dataset.feeMinor, 10) : NaN;
        fee = isFinite(f) ? f : null;
      }
      if (fee === null) {
        if (d === 'adrese') { outDel.textContent = 'İlçeye göre'; outTot.textContent = money(sub) + ' + teslimat'; }
        return;
      }
      outDel.textContent = fee === 0 ? 'Ücretsiz' : money(fee);
      outTot.textContent = money(sub + fee);
    }
    function current() { var c = form.querySelector('input[name="delivery"]:checked'); return c ? c.value : ''; }
    function apply() {
      var d = current();
      if (block) {
        block.hidden = d !== 'adrese';
        block.querySelectorAll('input, select, textarea').forEach(function (el) { el.disabled = d !== 'adrese'; });
        block.querySelectorAll('[name="address"], [name="town"]').forEach(function (el) {
          if (d === 'adrese') { el.required = true; el.setAttribute('aria-required', 'true'); }
          else { el.required = false; el.removeAttribute('aria-required'); }
        });
      }
      updateSummary(d);
      var ok = allowed[d] || [];
      var checkedGone = false;
      pays.forEach(function (p) {
        var fine = !d || ok.indexOf(p.value) !== -1;
        p.disabled = !fine;
        var wrap = p.closest('.choice'); if (wrap) wrap.setAttribute('aria-disabled', fine ? 'false' : 'true');
        if (!fine && p.checked) { p.checked = false; checkedGone = true; }
      });
      if (checkedGone) { for (var i = 0; i < pays.length; i++) { if (!pays[i].disabled) { pays[i].checked = true; break; } } }
    }
    radios.forEach(function (r) { r.addEventListener('change', apply); });
    if (town) town.addEventListener('change', apply);
    apply();
  }

  /* ---- cift gonderim kilidi: ilk gonderimden sonra dugme kilitlenir; geri tusuyla donulunce acilir ---- */
  function initLock() {
    document.querySelectorAll('form[data-lock]').forEach(function (form) {
      var btn = form.querySelector('[type="submit"]');
      if (!btn) return;
      var label = btn.textContent, sent = false;
      form.addEventListener('submit', function (e) {
        if (sent) { e.preventDefault(); return; }
        sent = true;
        btn.setAttribute('aria-disabled', 'true');
        if (btn.dataset.busy) btn.textContent = btn.dataset.busy;
        var st = form.querySelector('[data-form-status]'); if (st && btn.dataset.busy) st.textContent = btn.dataset.busy;
      });
      window.addEventListener('pageshow', function (ev) {
        if (!ev.persisted) return;
        sent = false; btn.removeAttribute('aria-disabled'); btn.textContent = label;
      });
    });
  }

  /* ---- sunucu hatasi olan formda ilk hatali alana odak ---- */
  function focusFirstError() {
    var sum = document.getElementById('hata-ozeti');
    if (sum) { if (!sum.hasAttribute('tabindex')) sum.setAttribute('tabindex', '-1'); sum.focus({ preventScroll: false }); return; }
    var bad = document.querySelector('[aria-invalid="true"]');
    if (bad && typeof bad.focus === 'function') bad.focus({ preventScroll: false });
  }

  /* ---- sepet sayfasi: adet degisince guncelle dugmesi gorunur kalir (JS gerekmez); burada ek is yok ---- */

  /* ---- yuklemede dolu gelen durum bolgesi okunmaz: bolge bosaltilip ayni metin dugumleri bir kez geri konur ---- */
  function initFlash() {
    document.querySelectorAll('[role="status"]').forEach(function (region) {
      if (region.hasAttribute('data-live') || region.hasAttribute('data-form-status') || !region.firstChild) return;
      var nodes = [].slice.call(region.childNodes);
      nodes.forEach(function (n) { region.removeChild(n); });
      window.clearTimeout(region._flashTimer);
      region._flashTimer = window.setTimeout(function () { nodes.forEach(function (n) { region.appendChild(n); }); }, 120);
    });
  }

  /* ---- telefon/tablet menusu (<=1023): acikken sayfa icerigi inert, odak ilk baglantida; kapaninca inert kalkar ---- */
  function initMenu() {
    var nav = document.querySelector('.nav');
    if (!nav || !window.MutationObserver) return;
    var behind = function () { return document.querySelectorAll('main, footer, .topbar, .actionbar'); };
    var wasOpen = nav.classList.contains('is-open');
    new MutationObserver(function () {
      var open = nav.classList.contains('is-open');
      if (open === wasOpen) return;
      wasOpen = open;
      behind().forEach(function (el) {
        if (open) { if (!el.hasAttribute('inert')) { el.setAttribute('inert', ''); el.dataset.menuInert = '1'; } }
        else if (el.dataset.menuInert) { delete el.dataset.menuInert; el.removeAttribute('inert'); }
      });
      if (open) { var first = nav.querySelector('.nav__link'); if (first) first.focus({ preventScroll: true }); }
    }).observe(nav, { attributes: true, attributeFilter: ['class'] });
  }

  function init() { initSteppers(); initAdd(); initDelivery(); initLock(); initFlash(); initMenu(); focusFirstError(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
