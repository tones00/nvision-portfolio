// Gallery page: collection cards -> photo grid (gallery.html#slug) -> lightbox.
(() => {
  const $ = (id) => document.getElementById(id);
  const overview = $('overview');
  const album = $('album');
  const grid = $('grid');
  const lb = $('lightbox');
  const lbImg = $('lb-img');
  let data = null;
  let current = null; // current category
  let index = 0; // current photo in lightbox
  let lastFocus = null;

  fetch('/assets/data/gallery.json')
    .then((r) => r.json())
    .then((json) => {
      data = json.categories;
      renderOverview();
      route();
      window.addEventListener('hashchange', route);
    })
    .catch((err) => console.error('Could not load gallery', err));

  function renderOverview() {
    $('cats').innerHTML = data
      .map(
        (c) => `
        <a class="cat" href="#${c.slug}">
          <div class="frame"><img src="/${c.cover}" alt="" loading="lazy" decoding="async" /></div>
          <div class="cat-meta"><h3>${c.title}</h3><span class="label">${c.count} photos</span></div>
        </a>`,
      )
      .join('');
    $('tabs').innerHTML = data.map((c) => `<a href="#${c.slug}" data-slug="${c.slug}">${c.title}</a>`).join('');
  }

  function route() {
    const slug = location.hash.slice(1);
    const cat = data.find((c) => c.slug === slug);
    if (!cat) {
      current = null;
      album.hidden = true;
      overview.hidden = false;
      document.title = 'Gallery — nvision';
      return;
    }
    current = cat;
    overview.hidden = true;
    album.hidden = false;
    document.title = `${cat.title} — nvision`;
    $('album-title').textContent = cat.title;
    $('album-count').textContent = `${cat.count} photos`;
    document.querySelectorAll('#tabs a').forEach((a) => a.setAttribute('aria-current', String(a.dataset.slug === slug)));
    grid.innerHTML = cat.photos
      .map(
        (p, i) =>
          `<button type="button" data-i="${i}" aria-label="Open photo ${i + 1}"><img src="/${p.thumb}" width="${p.w}" height="${p.h}" alt="" loading="lazy" decoding="async" /></button>`,
      )
      .join('');
    grid.querySelectorAll('img').forEach((img) => {
      if (img.complete) img.classList.add('is-loaded');
      else img.addEventListener('load', () => img.classList.add('is-loaded'), { once: true });
    });
    window.scrollTo({ top: 0 });
  }

  grid.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-i]');
    if (btn) open(Number(btn.dataset.i));
  });

  // ---- lightbox ----
  function show(i) {
    const photos = current.photos;
    index = (i + photos.length) % photos.length;
    lbImg.src = '/' + photos[index].full;
    lbImg.alt = `${current.title}, photo ${index + 1}`;
    $('lb-count').textContent = `${index + 1} / ${photos.length}`;
    // Preload neighbours.
    [index + 1, index - 1].forEach((k) => {
      const p = photos[(k + photos.length) % photos.length];
      new Image().src = '/' + p.full;
    });
  }

  function open(i) {
    lastFocus = document.activeElement;
    show(i);
    lb.classList.add('is-open');
    document.body.style.overflow = 'hidden';
    $('lb-close').focus();
  }

  function close() {
    lb.classList.remove('is-open');
    document.body.style.overflow = '';
    lastFocus?.focus();
  }

  $('lb-close').addEventListener('click', close);
  $('lb-prev').addEventListener('click', () => show(index - 1));
  $('lb-next').addEventListener('click', () => show(index + 1));
  $('lb-stage').addEventListener('click', (e) => {
    if (e.target.id === 'lb-stage') close();
  });
  document.addEventListener('keydown', (e) => {
    if (!lb.classList.contains('is-open')) return;
    if (e.key === 'Escape') close();
    if (e.key === 'ArrowRight') show(index + 1);
    if (e.key === 'ArrowLeft') show(index - 1);
  });

  let x0 = null;
  lb.addEventListener('touchstart', (e) => (x0 = e.touches[0].clientX), { passive: true });
  lb.addEventListener('touchend', (e) => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0;
    if (Math.abs(dx) > 40) show(index + (dx < 0 ? 1 : -1));
    x0 = null;
  });
})();
