// Shared site behaviour: nav, reveal-on-scroll, lazy videos, sound toggles, home slideshows.
(() => {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---- nav ----
  const nav = document.getElementById('nav');
  const toggle = document.getElementById('nav-toggle');
  const onScroll = () => nav.classList.toggle('is-solid', window.scrollY > 24);
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });
  toggle?.addEventListener('click', () => {
    const open = document.body.classList.toggle('nav-open');
    toggle.setAttribute('aria-expanded', String(open));
  });
  document.querySelectorAll('.nav-links a').forEach((a) =>
    a.addEventListener('click', () => {
      document.body.classList.remove('nav-open');
      toggle?.setAttribute('aria-expanded', 'false');
    }),
  );
  document.querySelectorAll('[data-year]').forEach((el) => (el.textContent = new Date().getFullYear()));

  // ---- reveal on scroll ----
  const revealIO = new IntersectionObserver(
    (entries) =>
      entries.forEach((e) => {
        if (e.isIntersecting) {
          e.target.classList.add('is-in');
          revealIO.unobserve(e.target);
        }
      }),
    { rootMargin: '0px 0px -8% 0px' },
  );
  document.querySelectorAll('.reveal').forEach((el) => revealIO.observe(el));

  // ---- videos: play only while on screen ----
  const videos = document.querySelectorAll('video[data-autoplay], video[data-lazy]');
  const videoIO = new IntersectionObserver(
    (entries) =>
      entries.forEach(({ target: v, isIntersecting }) => {
        if (isIntersecting) {
          if (v.preload === 'none') v.preload = 'auto';
          if (!reduceMotion || v.dataset.userPlay) v.play().catch(() => {});
        } else {
          v.pause();
        }
      }),
    { threshold: 0.25 },
  );
  videos.forEach((v) => videoIO.observe(v));

  // Sound toggle: unmuting one video mutes the others.
  document.querySelectorAll('[data-sound]').forEach((btn) => {
    const video = btn.parentElement.querySelector('video');
    btn.addEventListener('click', () => {
      const turnOn = video.muted;
      document.querySelectorAll('video').forEach((v) => (v.muted = true));
      document.querySelectorAll('[data-sound]').forEach((b) => {
        b.textContent = 'Sound off';
        b.setAttribute('aria-pressed', 'false');
      });
      if (turnOn) {
        video.muted = false;
        video.dataset.userPlay = '1';
        video.play().catch(() => {});
        btn.textContent = 'Sound on';
        btn.setAttribute('aria-pressed', 'true');
      }
    });
  });

  // ---- home slideshows ----
  const shows = document.querySelectorAll('[data-show]');
  if (!shows.length) return;

  const SLIDE_MS = 4500;
  const arrow = (d) =>
    `<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>`;

  fetch('/assets/data/home.json')
    .then((r) => r.json())
    .then((data) => shows.forEach((el) => buildShow(el, data[el.dataset.show] || [])))
    .catch((err) => console.error('Could not load slideshows', err));

  function buildShow(el, slides) {
    if (!slides.length) return;
    const ratio = el.dataset.ratio || 'portrait';
    el.style.setProperty('--slide-ms', `${SLIDE_MS}ms`);
    el.innerHTML = `
      <div class="frame frame--${ratio} slides">
        ${slides
          .map(
            (s, i) =>
              `<img src="${i < 2 ? '/' + s.src : ''}" data-src="/${s.src}" width="${s.w}" height="${s.h}" alt="" loading="${i === 0 ? 'eager' : 'lazy'}" decoding="async"${i === 0 ? ' class="is-active"' : ''} />`,
          )
          .join('')}
      </div>
      <div class="slide-bar"><i></i></div>
      <div class="slide-ui">
        <span class="slide-count" aria-live="polite"></span>
        <div class="slide-btns">
          <button type="button" data-dir="-1" aria-label="Previous photo">${arrow('M9 2 4 7l5 5')}</button>
          <button type="button" data-dir="1" aria-label="Next photo">${arrow('M5 2l5 5-5 5')}</button>
        </div>
      </div>`;

    const imgs = [...el.querySelectorAll('.slides img')];
    const count = el.querySelector('.slide-count');
    const bar = el.querySelector('.slide-bar i');
    const pad = (n) => String(n).padStart(2, '0');
    let i = 0;
    let timer = null;
    let visible = false;

    const load = (k) => {
      const img = imgs[k];
      if (img && !img.getAttribute('src')) img.src = img.dataset.src;
    };

    const go = (next) => {
      imgs[i].classList.remove('is-active');
      i = (next + imgs.length) % imgs.length;
      load(i);
      load(i + 1);
      imgs[i].classList.add('is-active');
      count.textContent = `${pad(i + 1)} / ${pad(imgs.length)}`;
      restart();
    };

    const restart = () => {
      clearTimeout(timer);
      bar.classList.remove('is-running');
      if (!visible || reduceMotion || imgs.length < 2) return;
      void bar.offsetWidth; // restart CSS animation
      bar.classList.add('is-running');
      timer = setTimeout(() => go(i + 1), SLIDE_MS);
    };

    el.querySelectorAll('[data-dir]').forEach((b) => b.addEventListener('click', () => go(i + Number(b.dataset.dir))));

    // Swipe on touch screens.
    let x0 = null;
    const frame = el.querySelector('.slides');
    frame.addEventListener('touchstart', (e) => (x0 = e.touches[0].clientX), { passive: true });
    frame.addEventListener('touchend', (e) => {
      if (x0 === null) return;
      const dx = e.changedTouches[0].clientX - x0;
      if (Math.abs(dx) > 40) go(i + (dx < 0 ? 1 : -1));
      x0 = null;
    });

    new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      restart();
    }, { threshold: 0.4 }).observe(el);

    count.textContent = `${pad(1)} / ${pad(imgs.length)}`;
    if (imgs.length < 2) el.querySelector('.slide-btns').hidden = true;
  }
})();
