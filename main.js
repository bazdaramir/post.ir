(function () {
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* ---------- navigation ---------- */
  var nav = $('#nav'), toggle = $('#navToggle');
  var onScroll = function () { nav.classList.toggle('is-stuck', window.scrollY > 24); };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
  function setMenu(open) { nav.classList.toggle('is-open', open); toggle.setAttribute('aria-expanded', String(open)); }
  toggle.addEventListener('click', function () { setMenu(!nav.classList.contains('is-open')); });
  $$('#navLinks a').forEach(function (a) { a.addEventListener('click', function () { setMenu(false); }); });

  /* ---------- tracking form: opens the official tracking site with the code filled in ---------- */
  var form = $('#trackForm'), input = $('#trackInput'), msg = $('#trackMsg'), hint = msg.textContent;
  function latinDigits(s) {
    return s.replace(/[۰-۹]/g, function (d) { return d.charCodeAt(0) - 1776; })
            .replace(/[٠-٩]/g, function (d) { return d.charCodeAt(0) - 1632; })
            .replace(/[\s-]/g, '');
  }
  input.addEventListener('input', function () { msg.textContent = hint; msg.classList.remove('is-error'); input.removeAttribute('aria-invalid'); });
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var code = latinDigits(input.value);
    if (!/^\d{13,24}$/.test(code)) {
      msg.textContent = 'شماره‌ی مرسوله باید فقط عدد و بین ۱۳ تا ۲۴ رقم باشد.';
      msg.classList.add('is-error');
      input.setAttribute('aria-invalid', 'true');
      input.focus();
      return;
    }
    window.open('https://tracking.post.ir/?id=' + code, '_blank', 'noopener');
  });

  /* ---------- tabs ---------- */
  var tabs = $$('[role="tab"]');
  function selectTab(tab) {
    tabs.forEach(function (t) {
      var on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
    });
  }
  tabs.forEach(function (t, i) {
    t.addEventListener('click', function () { selectTab(t); });
    t.addEventListener('keydown', function (e) {
      var step = e.key === 'ArrowLeft' ? 1 : e.key === 'ArrowRight' ? -1 : 0; // RTL
      if (!step) return;
      e.preventDefault();
      var next = tabs[(i + step + tabs.length) % tabs.length];
      selectTab(next);
      next.focus();
    });
  });

  /* ---------- isometric parcel stacks ---------- */
  var SPOTS = [[0, 24], [22, 36], [44, 24], [22, 12], [44, 48], [0, 48]];
  $$('.stack').forEach(function (el) {
    var n = +el.dataset.n, big = el.classList.contains('stack--big'), k = big ? 1.27 : 1;
    var spots = n === 1 ? [[22, 30]] : SPOTS.slice(0, n).sort(function (a, b) { return a[1] - b[1]; });
    el.innerHTML = spots.map(function (p) {
      return '<svg aria-hidden="true" style="left:' + p[0] * k + 'px;top:' + p[1] * k + 'px"><use href="#i-cube"/></svg>';
    }).join('');
  });

  /* ---------- scroll reveal ---------- */
  if ('IntersectionObserver' in window) {
    document.documentElement.classList.add('js');
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px' });
    $$('.reveal').forEach(function (el) { io.observe(el); });
  }

  /* ---------- 3D scenes ---------- */
  var soundBtn = $('#soundBtn');
  try {
    var probe = document.createElement('canvas');
    if (!(probe.getContext('webgl2') || probe.getContext('webgl'))) throw 0;
  } catch (e) { soundBtn.hidden = true; return; } // no WebGL: copy reads fine on its own

  // counters are built only when they come near the viewport
  var lazy = new IntersectionObserver(function (entries) {
    entries.forEach(function (en) {
      if (!en.isIntersecting || !window.PostOfficeCounter) return;
      lazy.unobserve(en.target);
      window.PostOfficeCounter.mount(en.target, {
        fontFamily: 'Vazirmatn, Tahoma, sans-serif',
        quality: window.innerWidth < 640 ? 'low' : 'high'
      });
    });
  }, { rootMargin: '300px 0px' });
  $$('canvas[data-counter]').forEach(function (c) { lazy.observe(c); });

  // hero
  var canvas = $('#postCanvas'), card = $('#parcelCard');
  var hero = null, narrow = null;

  function fill(info) {
    if (!info) { card.classList.remove('is-open'); return; }
    var set = function (k, v) { $('[data-f="' + k + '"]', card).textContent = v; };
    set('tracking', info.tracking.replace(/(\d{4})(?=\d)/g, '$1 '));
    set('status', info.status);
    set('route', info.from + ' ← ' + info.to);
    set('service', info.service);
    set('weight', info.weight);
    var ol = $('[data-f="steps"]', card);
    ol.textContent = '';
    info.steps.forEach(function (s, i) {
      var li = document.createElement('li');
      li.textContent = s;
      if (i <= info.step) li.className = 'done';
      if (i === info.step) li.className += ' now';
      ol.appendChild(li);
    });
    card.classList.add('is-open');
  }

  function mountHero() {
    if (!window.PostalTruckHero) return;
    var isNarrow = window.innerWidth < 768;
    if (hero && isNarrow === narrow) return;
    var wasOn = hero && hero.soundOn;
    if (hero) hero.dispose();
    narrow = isNarrow;
    fill(null);
    hero = window.PostalTruckHero.mount(canvas, isNarrow
      ? { compact: true, quality: 'low', card: card, onSelect: fill }
      : {
          compact: false, card: card, onSelect: fill, volume: 0.5,
          region: [0.02, 0.56],
          truckFade: [0.48, 0.66],
          edge: { center: [0.3, 0.5], radius: [0.4, 0.7], inner: 0.4 }
        });
    if (wasOn) hero.setSound(true);
  }

  $('#parcelClose').addEventListener('click', function () { if (hero) hero.select(null); });
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape') { setMenu(false); if (hero) hero.select(null); } });
  soundBtn.addEventListener('click', function () {
    var on = soundBtn.getAttribute('aria-pressed') !== 'true';
    if (hero) hero.setSound(on);
    var label = on ? 'قطع صدا' : 'پخش صدا';
    soundBtn.setAttribute('aria-pressed', String(on));
    soundBtn.setAttribute('aria-label', label);
    soundBtn.title = label;
  });
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) soundBtn.hidden = true;

  var rt;
  window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(mountHero, 150); });
  mountHero();
})();
