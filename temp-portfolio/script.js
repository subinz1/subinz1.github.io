/**
 * Subin George Malana — Redesigned Portfolio 2026 Script
 * Features: High-Performance Canvas Snowfall, Count-Up Animations, System Deck, Copy Triggers
 */

(function () {
  'use strict';

  // --- Theme Management ---
  const root = document.documentElement;
  const themeToggle = document.querySelector('[data-theme-toggle]');
  const storedTheme = localStorage.getItem('theme') || 
    (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');

  function applyTheme(theme) {
    root.dataset.theme = theme;
    localStorage.setItem('theme', theme);
    if (themeToggle) {
      themeToggle.setAttribute('aria-label', `Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`);
      themeToggle.innerHTML = theme === 'dark' ? '<span>◐</span>' : '<span>◑</span>';
    }
  }

  applyTheme(storedTheme);

  if (themeToggle) {
    themeToggle.addEventListener('click', () => {
      const nextTheme = root.dataset.theme === 'dark' ? 'light' : 'dark';
      applyTheme(nextTheme);
    });
  }

  // --- Mobile Menu Toggle ---
  const menuToggle = document.querySelector('[data-menu-toggle]');
  const siteNav = document.querySelector('[data-site-nav]');

  if (menuToggle && siteNav) {
    menuToggle.addEventListener('click', () => {
      const isOpen = siteNav.classList.toggle('is-open');
      menuToggle.setAttribute('aria-expanded', String(isOpen));
    });

    siteNav.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => {
        siteNav.classList.remove('is-open');
        menuToggle.setAttribute('aria-expanded', 'false');
      });
    });
  }

  // --- Header Scroll Shadow ---
  const header = document.querySelector('[data-header]');
  if (header) {
    window.addEventListener('scroll', () => {
      header.classList.toggle('is-scrolled', window.scrollY > 20);
    }, { passive: true });
  }

  // --- High-Performance 3D Canvas Snowfall ---
  const canvas = document.getElementById('snow-canvas');
  if (canvas && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const ctx = canvas.getContext('2d');
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    window.addEventListener('resize', () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    });

    const FLAKE_COUNT = Math.min(100, Math.floor(window.innerWidth / 15));
    const flakes = [];
    let mouseX = width / 2;
    let mouseY = -100;
    let wind = 0;

    window.addEventListener('mousemove', (e) => {
      mouseX = e.clientX;
      mouseY = e.clientY;
      wind = (e.clientX - width / 2) / (width / 2) * 0.8;
    }, { passive: true });

    for (let i = 0; i < FLAKE_COUNT; i++) {
      flakes.push({
        x: Math.random() * width,
        y: Math.random() * height,
        radius: Math.random() * 2.8 + 0.8,
        density: Math.random() * 1.5 + 0.5,
        opacity: Math.random() * 0.7 + 0.2,
        swaySpeed: Math.random() * 0.02 + 0.01,
        swayAngle: Math.random() * Math.PI * 2,
      });
    }

    function renderSnow() {
      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        f.swayAngle += f.swaySpeed;
        const swayX = Math.sin(f.swayAngle) * 0.8;

        // Subtle mouse repulsion
        const dx = mouseX - f.x;
        const dy = mouseY - f.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        let pushX = 0;
        if (dist < 100) {
          pushX = -(dx / dist) * 1.5;
        }

        f.x += swayX + wind * 0.5 + pushX;
        f.y += f.density * 1.1;

        // Wrap around bounds
        if (f.y > height) {
          f.y = -10;
          f.x = Math.random() * width;
        }
        if (f.x > width + 10) f.x = -10;
        if (f.x < -10) f.x = width + 10;

        ctx.beginPath();
        ctx.arc(f.x, f.y, f.radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 255, 255, ${f.opacity})`;
        ctx.shadowColor = 'rgba(255, 255, 255, 0.4)';
        ctx.shadowBlur = f.radius > 2 ? 4 : 0;
        ctx.fill();
      }

      requestAnimationFrame(renderSnow);
    }

    requestAnimationFrame(renderSnow);
  }

  // --- Metric Counter Count-Up Animation ---
  const countElements = document.querySelectorAll('[data-counter]');
  if ('IntersectionObserver' in window && countElements.length > 0) {
    const counterObserver = new IntersectionObserver((entries, observer) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const target = entry.target;
        const finalValue = parseInt(target.dataset.counter, 10);
        const suffix = target.dataset.suffix || '';
        let start = 0;
        const duration = 1400;
        const startTime = performance.now();

        function updateCounter(currentTime) {
          const elapsed = currentTime - startTime;
          const progress = Math.min(elapsed / duration, 1);
          // Ease-out cubic
          const eased = 1 - Math.pow(1 - progress, 3);
          const current = Math.floor(eased * finalValue);
          target.textContent = current + suffix;

          if (progress < 1) {
            requestAnimationFrame(updateCounter);
          } else {
            target.textContent = finalValue + suffix;
          }
        }

        requestAnimationFrame(updateCounter);
        observer.unobserve(target);
      });
    }, { threshold: 0.2 });

    countElements.forEach((el) => counterObserver.observe(el));
  }

  // --- Interactive System Deck Tabs ---
  const systemDeck = document.querySelector('[data-system-deck]');
  if (systemDeck) {
    const tabs = [...systemDeck.querySelectorAll('[data-system-tab]')];
    const panels = [...systemDeck.querySelectorAll('[data-system-panel]')];

    function activateSystem(id, focusTab = false) {
      tabs.forEach((tab) => {
        const isMatch = tab.dataset.systemTab === id;
        tab.classList.toggle('is-active', isMatch);
        tab.setAttribute('aria-selected', String(isMatch));
        tab.tabIndex = isMatch ? 0 : -1;
        if (isMatch && focusTab) tab.focus();
      });

      panels.forEach((panel) => {
        const isMatch = panel.dataset.systemPanel === id;
        panel.hidden = !isMatch;
        panel.classList.toggle('is-active', isMatch);
      });
    }

    tabs.forEach((tab, idx) => {
      tab.addEventListener('click', () => activateSystem(tab.dataset.systemTab));
      tab.addEventListener('keydown', (e) => {
        let targetIdx = null;
        if (e.key === 'ArrowDown' || e.key === 'ArrowRight') targetIdx = (idx + 1) % tabs.length;
        if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') targetIdx = (idx - 1 + tabs.length) % tabs.length;
        if (e.key === 'Home') targetIdx = 0;
        if (e.key === 'End') targetIdx = tabs.length - 1;

        if (targetIdx !== null) {
          e.preventDefault();
          activateSystem(tabs[targetIdx].dataset.systemTab, true);
        }
      });
    });
  }

  // --- Copy to Clipboard on Code/Skills ---
  const copyButtons = document.querySelectorAll('[data-copy-text]');
  copyButtons.forEach((btn) => {
    btn.addEventListener('click', async () => {
      const text = btn.dataset.copyText;
      if (!text) return;

      try {
        await navigator.clipboard.writeText(text);
        showToast(`Copied to clipboard: ${text}`);
      } catch {
        showToast('Unable to copy text.');
      }
    });
  });

  // --- Toast Notifications ---
  const toast = document.querySelector('[data-toast]');
  let toastTimer;
  function showToast(msg) {
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.remove('is-visible');
    }, 3800);
  }

  // --- Formspree Contact Form ---
  const contactForm = document.querySelector('[data-contact-form]');
  if (contactForm) {
    contactForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const submitBtn = contactForm.querySelector('[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;

      try {
        const response = await fetch(contactForm.action, {
          method: 'POST',
          body: new FormData(contactForm),
          headers: { Accept: 'application/json' },
        });

        if (response.ok) {
          contactForm.reset();
          showToast('Thank you! Your connection request has been sent.');
        } else {
          showToast('Failed to send request. Please try again.');
        }
      } catch {
        showToast('Network error sending request. Please email directly.');
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }
})();
