/* The page remains readable until both local animation libraries and their stylesheet are ready. */
(() => {
  const gsap = window.gsap;
  const ScrollTrigger = window.ScrollTrigger;
  if (!gsap || !ScrollTrigger || !window.IntersectionObserver) return;
  gsap.registerPlugin(ScrollTrigger);

  const textTargets = [
    'main h1:not(.sr-only, .screen-reader-text)',
    '.kho-editorial__intro-text > p, .kho-editorial__quote, .kho-editorial__achievements-text > p, .kho-editorial__ensemble-text > p',
    '.kho-home-heading > h2, .kho-editorial__section-head > h2, .kho-support-copy > p, .kho-support-quote blockquote',
    '.kho-afisha-group > h2, .kho-event-related-heading > h2, .kho-event-hero-info > .kho-event-date',
    '.kho-event-intro :is(h2,p), .kho-event-artist :is(h2,p), .kho-event-programme h2',
    '.kho-story-lead, .kho-story-quote, .kho-story-project-title, .kho-story-project-kicker, .kho-story p:not(blockquote p)',
    '.ps-program-text h2, .ps-detail-body > p, .ps-page h2, .ps-online h3, .ps-letter > p',
    '.kho-reading__intro, .kho-reading__meta, .kho-reading__body :is(h2,h3,p,blockquote)',
    '.kho-booking > h2, .kho-pdf-media__other > h2, .kho-empty, .kho-support-copy > p'
  ].join(',');
  const cardTargets = '.kho-home-card, .kho-event-card, .kho-pdf-media-card, .kho-editorial-card, .kho-support-card';
  const controlTargets = 'a, button, input, select, textarea, summary, [tabindex]:not([tabindex="-1"])';
  const frameTargets = [
    '.kho-hero, .kho-motion-frame, .ps-motion-window, .kho-pdf-media-card__photo',
    '.kho-story figure.wp-block-image:not(.kho-story-logo)',
    '.kho-reading__body figure.wp-block-image, .kho-concert-content figure.wp-block-image'
  ].join(',');
  const barePhotos = [
    '.kho-editorial__portrait > img, .kho-editorial__achievements > img, .kho-editorial__ensemble > img',
    'img.kho-event-hero-photo, img.kho-reading__cover'
  ].join(',');
  const excluded = '[hidden], [inert], [aria-hidden=true], form, .wp-block-embed, .wp-block-audio, .wp-block-video';
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  let stop = () => {};

  function start() {
    stop();
    stop = () => {};
    const main = document.querySelector('main');
    if (!main || reduce.matches || getComputedStyle(document.documentElement).getPropertyValue('--kho-motion-enabled').trim() !== '1') return;
    const wrapped = [];
    const photos = new Map();
    const scrollEffects = [];
    const pending = new Set();
    const entering = new Map();
    const events = new AbortController();
    const {signal} = events;
    let refreshFrame = 0;

    function visibleLayout(node) {
      return !node.closest(excluded) && node.getClientRects().length && node.offsetWidth > 0;
    }

    for (const img of main.querySelectorAll(barePhotos)) {
      if (!visibleLayout(img)) continue;
      const frame = document.createElement('div');
      frame.className = 'kho-motion-frame';
      if (img.classList.contains('kho-reading__cover')) frame.classList.add('kho-motion-cover');
      img.before(frame);
      frame.append(img);
      wrapped.push(frame);
    }
    const resize = window.ResizeObserver ? new ResizeObserver(refresh) : null;
    function refresh() {
      if (refreshFrame || signal.aborted) return;
      refreshFrame = requestAnimationFrame(() => { refreshFrame = 0; ScrollTrigger.refresh(); });
    }

    for (const frame of main.querySelectorAll(frameTargets)) {
      if (!visibleLayout(frame)) continue;
      const img = frame.querySelector(':scope > img, :scope > a:only-child > img, :scope > picture:only-child > img');
      if (!img || frame.querySelector('figcaption')) continue;
      const hero = frame.matches('.kho-hero');
      const progress = {value: 0};
      let height = 0;
      let travel = 0;
      function measure() {
        height = Math.max(1, frame.clientHeight);
        const mobile = window.innerWidth <= 680;
        travel = hero ? Math.min(height * .30, mobile ? 124 : 220) : Math.min(height * .14, mobile ? 54 : 114);
      }
      function paint() {
        const y = hero ? travel * progress.value : travel * (2 * progress.value - 1);
        // The hero's receding upper edge is already above the viewport. Interior frames need a little overscan.
        const scale = hero ? 1 : 1 + 2 * Math.abs(y) / height;
        img.style.setProperty('--kho-photo-y', y.toFixed(2) + 'px');
        img.style.setProperty('--kho-photo-scale', scale.toFixed(4));
      }
      measure();
      frame.classList.add('kho-motion-photo-window');
      img.classList.add('kho-motion-photo');
      photos.set(frame, img);
      const tween = gsap.to(progress, {
        value: 1, ease: 'none', onUpdate: paint,
        scrollTrigger: {
          trigger: frame, start: hero ? 'top top' : 'top 96%', end: hero ? 'bottom top' : 'bottom 4%',
          scrub: .6, onRefreshInit: measure, onRefresh: paint,
          onToggle: self => img.classList.toggle('kho-motion-photo-active', self.isActive)
        }
      });
      scrollEffects.push(tween);
      paint();
      resize?.observe(frame);
    }

    const targets = main.querySelectorAll([textTargets, cardTargets, frameTargets].join(','));
    const imageReady = new WeakSet();
    const observer = new IntersectionObserver(entries => {
      let order = 0;
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const el = entry.target;
        observer.unobserve(el);
        const img = photos.get(el);
        const delay = Math.min(order++, 3) * .085;
        if (img && !img.complete) {
          const loaded = () => {
            if (signal.aborted || imageReady.has(el)) return;
            imageReady.add(el);
            reveal(el, delay);
          };
          img.addEventListener('load', loaded, {once: true, signal});
          img.addEventListener('error', loaded, {once: true, signal});
        } else {
          reveal(el, delay);
        }
      }
    }, {rootMargin: '0px 0px -5% 0px'});

    function finish(el) {
      const current = entering.get(el);
      if (current) {
        current.timeline.kill();
        current.restore();
        entering.delete(el);
      }
      pending.delete(el);
      observer.unobserve(el);
      el.classList.remove('kho-motion-waiting', 'kho-motion-reveal', 'kho-motion-action-reveal');
      for (const prop of ['--kho-enter-y', '--kho-enter-alpha', '--kho-enter-cut', '--kho-enter-side']) el.style.removeProperty(prop);
    }

    function reveal(el, delay) {
      if (!pending.has(el)) return;
      const rect = el.getBoundingClientRect();
      if (el.matches(':focus-within') || rect.bottom <= 0) { finish(el); return; }
      const visual = el.matches(frameTargets);
      const heading = el.matches('h1,h2,h3');
      const card = el.matches(cardTargets);
      const actionable = card || el.closest(controlTargets) || el.querySelector(controlTargets);
      const hero = el.matches('.kho-hero');
      const oldLabel = el.getAttribute('aria-label');
      const original = el.textContent;
      const words = original.trim().split(/\s+/);
      let pieces = [];
      let restore = () => {};
      // Simple text-only headings can rise word by word without changing links, manual breaks or editor markup.
      if (!actionable && heading && !el.children.length && words.length >= 2 && words.length <= 8 && words.every(w => w.length <= 18)) {
        const fragment = document.createDocumentFragment();
        for (const text of original.split(/(\s+)/)) {
          if (!text.trim()) { fragment.append(document.createTextNode(text)); continue; }
          const mask = document.createElement('span');
          const word = document.createElement('span');
          mask.className = 'kho-motion-word-mask';
          mask.setAttribute('aria-hidden', 'true');
          word.textContent = text;
          mask.append(word);
          fragment.append(mask);
          pieces.push(word);
        }
        el.setAttribute('aria-label', oldLabel || original.trim());
        el.replaceChildren(fragment);
        restore = () => {
          el.textContent = original;
          if (oldLabel === null) el.removeAttribute('aria-label'); else el.setAttribute('aria-label', oldLabel);
        };
      }

      el.classList.remove('kho-motion-waiting');
      el.classList.add(actionable ? 'kho-motion-action-reveal' : 'kho-motion-reveal');
      const timeline = gsap.timeline({delay, onComplete: () => finish(el)});
      entering.set(el, {timeline, restore});
      if (actionable) {
        // A pointer press may focus the link before pointerup. Keep its painted and clickable boxes at rest.
        timeline.fromTo(el, {'--kho-enter-alpha': .25}, {'--kho-enter-alpha': 1, duration: .8, ease: 'power2.out'});
      } else if (pieces.length) {
        timeline.fromTo(pieces, {yPercent: 92, opacity: .14}, {yPercent: 0, opacity: 1, duration: 1.08, stagger: .075, ease: 'power3.out'});
      } else {
        const y = visual ? 0 : (heading ? 58 : 42);
        timeline.fromTo(el, {
          '--kho-enter-y': y + 'px', '--kho-enter-alpha': visual ? .42 : .08,
          '--kho-enter-cut': hero ? '66%' : heading ? '60%' : '0%',
          '--kho-enter-side': visual && !hero ? '48%' : '0%'
        }, {
          '--kho-enter-y': '0px', '--kho-enter-alpha': 1, '--kho-enter-cut': '0%', '--kho-enter-side': '0%',
          duration: hero ? 1.65 : visual ? 1.42 : 1.08, ease: 'power2.inOut'
        });
      }
    }

    for (const el of targets) {
      if (!visibleLayout(el)) continue;
      // Preserve whole-card click targets. Its photograph can still have independent scroll depth.
      if (el.parentElement.closest(cardTargets) || el.parentElement.closest(textTargets)) continue;
      const rect = el.getBoundingClientRect();
      if (rect.bottom <= 0) continue;
      pending.add(el);
      if (rect.top >= window.innerHeight * .95 || rect.left >= window.innerWidth || rect.right <= 0) {
        el.classList.add('kho-motion-waiting');
      }
      observer.observe(el);
    }

    main.addEventListener('focusin', e => {
      for (let node = e.target; node && node !== main; node = node.parentElement) {
        if (pending.has(node)) finish(node);
      }
    }, {signal});
    window.addEventListener('load', refresh, {once: true, signal});
    window.addEventListener('pageshow', refresh, {signal});
    document.fonts?.ready.then(refresh);
    stop = () => {
      events.abort();
      observer.disconnect();
      resize?.disconnect();
      cancelAnimationFrame(refreshFrame);
      for (const el of [...pending]) finish(el);
      for (const tween of scrollEffects) { tween.scrollTrigger.kill(); tween.kill(); }
      for (const [frame, img] of photos) {
        img.classList.remove('kho-motion-photo', 'kho-motion-photo-active');
        frame.classList.remove('kho-motion-photo-window');
        img.style.removeProperty('--kho-photo-y');
        img.style.removeProperty('--kho-photo-scale');
      }
      for (const frame of wrapped) frame.replaceWith(...frame.childNodes);
    };
  }

  reduce.addEventListener('change', start);
  window.addEventListener('kho:viewchange', start);
  start();
})();
