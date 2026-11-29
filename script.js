// ── Pixel Hero Stage: Decode, Adaptive Lift & Scroll-Pinned Parallax ──
(function initPixelHeroStage() {
  const stage = document.getElementById('heroStage');
  const heroSection = document.getElementById('hero');
  const hpCopy = document.getElementById('hpCopy');
  const hpLogoImg = document.getElementById('hpLogoImg');
  if (!stage || !heroSection) return;

  const LANDSCAPE_QUERY = '(min-width: 640px) and (min-aspect-ratio: 5/4)';
  const PIN_RATIO = 0.7;
  const motionOk = window.matchMedia('(prefers-reduced-motion: no-preference)');

  function computeLayoutVars() {
    const vh = window.innerHeight || 800;
    const isLandscape = window.matchMedia(LANDSCAPE_QUERY).matches;
    const copyHeight = hpCopy ? hpCopy.offsetHeight : 0;
    const rawLift = isLandscape ? Math.min(0, (vh * 0.44 - copyHeight) * 0.45) : 0;
    const clampedLift = Math.max(-0.12 * (stage.offsetHeight || vh), rawLift);

    stage.style.setProperty('--lift', `${clampedLift.toFixed(1)}px`);
    stage.style.setProperty('--logo-b', `${(hpLogoImg ? hpLogoImg.offsetHeight : 90)}px`);
    stage.style.setProperty('--bank-max', `${Math.round(vh * 0.14)}px`);
    if (hpLogoImg && (hpLogoImg.currentSrc || hpLogoImg.src)) {
      stage.style.setProperty('--logo-mask', `url("${hpLogoImg.currentSrc || hpLogoImg.src}")`);
    }
  }

  // Smooth damped 60fps lerp engine for mouse & scroll parallax
  let targetScroll = 0;
  let curScroll = 0;
  let targetMx = 0;
  let targetMy = 0;
  let curMx = 0;
  let curMy = 0;
  let lerpActive = false;

  function computeTargetScroll() {
    if (!motionOk.matches) {
      targetScroll = 0;
      return;
    }
    const vh = window.innerHeight || 800;
    const pinDistance = Math.max(vh * PIN_RATIO, 260);
    const rect = heroSection.getBoundingClientRect();
    const scrolled = Math.max(0, -rect.top);
    targetScroll = Math.min(1.4, scrolled / pinDistance);
  }

  function applyVarsNow() {
    stage.style.setProperty('--scroll-p', curScroll.toFixed(4));
    stage.style.setProperty('--mx', curMx.toFixed(4));
    stage.style.setProperty('--my', curMy.toFixed(4));
  }

  function tickLerp() {
    if (!motionOk.matches) {
      curScroll = 0; curMx = 0; curMy = 0;
      applyVarsNow();
      lerpActive = false;
      return;
    }
    curScroll += (targetScroll - curScroll) * 0.16;
    curMx += (targetMx - curMx) * 0.085;
    curMy += (targetMy - curMy) * 0.085;
    applyVarsNow();

    if (
      Math.abs(targetScroll - curScroll) > 0.0004 ||
      Math.abs(targetMx - curMx) > 0.0008 ||
      Math.abs(targetMy - curMy) > 0.0008
    ) {
      requestAnimationFrame(tickLerp);
    } else {
      curScroll = targetScroll;
      curMx = targetMx;
      curMy = targetMy;
      applyVarsNow();
      lerpActive = false;
    }
  }

  function kickLerp() {
    if (!lerpActive) {
      lerpActive = true;
      requestAnimationFrame(tickLerp);
    }
  }

  // Wait for hero images to decode before firing the intro transition
  const heroImgs = Array.from(stage.querySelectorAll('img'));
  const decodePromises = heroImgs.map((img) => {
    if (typeof img.decode === 'function') {
      return img.decode().catch(() => {});
    }
    return Promise.resolve();
  });

  let readySet = false;
  function revealStage() {
    if (readySet) return;
    readySet = true;
    computeLayoutVars();
    computeTargetScroll();
    curScroll = targetScroll;
    applyVarsNow();
    stage.dataset.ready = 'true';
    stage.dataset.intro = 'done';
  }

  Promise.allSettled(decodePromises).then(() => {
    requestAnimationFrame(revealStage);
  });
  setTimeout(revealStage, 1200);

  window.addEventListener('scroll', () => {
    computeTargetScroll();
    kickLerp();
  }, { passive: true });

  window.addEventListener('resize', () => {
    computeLayoutVars();
    computeTargetScroll();
    kickLerp();
  }, { passive: true });

  // Smooth full-viewport pointer parallax on desktop
  if (motionOk.matches) {
    window.addEventListener('pointermove', (e) => {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      const w = window.innerWidth || 1;
      const h = window.innerHeight || 1;
      targetMx = Math.max(-1, Math.min(1, (e.clientX / w - 0.5) * 2));
      targetMy = Math.max(-1, Math.min(1, (e.clientY / h - 0.5) * 2));
      kickLerp();
    }, { passive: true });

    document.addEventListener('mouseleave', () => {
      targetMx = 0;
      targetMy = 0;
      kickLerp();
    });
  }
})();

// ── High-Performance Scroll & Navigation Handler ──
const navbar = document.querySelector('.navbar');
const navItems = document.querySelectorAll('.nav-links a');
const sections = document.querySelectorAll('.section[id]');

// Navbar fixed position and background toggle
let scrollScheduled = false;
function updateNavbarScrollState() {
  if (!navbar) return;
  const scrollY = window.scrollY;

  // 1. Keep navbar fixed: smoothly transition from 38px (below ticker) to 0px (top of screen)
  if (scrollY < 38) {
    navbar.style.top = `${38 - scrollY}px`;
  } else {
    navbar.style.top = '0px';
  }

  // 2. Check when user has scrolled past the 3D background image section
  const heroSection = document.getElementById('hero');
  if (heroSection) {
    const heroBottom = (heroSection.offsetTop || 0) + heroSection.offsetHeight - (navbar.offsetHeight || 74) - 40;
    const isOutOfHero = scrollY >= Math.max(heroBottom, 120);
    navbar.classList.toggle('scrolled', isOutOfHero);
  } else {
    navbar.classList.toggle('scrolled', scrollY > 80);
  }
}

window.addEventListener('scroll', () => {
  if (!scrollScheduled) {
    scrollScheduled = true;
    requestAnimationFrame(() => {
      updateNavbarScrollState();
      scrollScheduled = false;
    });
  }
}, { passive: true });

window.addEventListener('resize', () => {
  updateNavbarScrollState();
}, { passive: true });

// Check immediately on script load
updateNavbarScrollState();

// Active nav link highlight using IntersectionObserver instead of synchronous offsetTop loops
const navObserver = new IntersectionObserver((entries) => {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      const id = entry.target.getAttribute('id');
      navItems.forEach(a => {
        a.classList.toggle('active', a.getAttribute('href') === '#' + id);
      });
    }
  });
}, { rootMargin: '-20% 0px -70% 0px', threshold: 0 });

sections.forEach(sec => navObserver.observe(sec));

// ── Mobile hamburger & navigation ──
const hamburger = document.querySelector('.hamburger');
const navLinks = document.querySelector('.nav-links');

function closeMobileMenu() {
  if (!navLinks) return;
  navLinks.classList.remove('open');
  document.body.classList.remove('nav-open');
  if (hamburger) {
    hamburger.setAttribute('aria-expanded', 'false');
    const spans = hamburger.querySelectorAll('span');
    spans.forEach(s => { s.style.transform = ''; s.style.opacity = ''; });
  }
}

function openMobileMenu() {
  if (!navLinks) return;
  navLinks.classList.add('open');
  document.body.classList.add('nav-open');
  if (hamburger) {
    hamburger.setAttribute('aria-expanded', 'true');
    const spans = hamburger.querySelectorAll('span');
    if (spans.length >= 3) {
      spans[0].style.transform = 'rotate(45deg) translate(5px, 5px)';
      spans[1].style.opacity = '0';
      spans[2].style.transform = 'rotate(-45deg) translate(5px, -5px)';
    }
  }
}

if (hamburger && navLinks) {
  hamburger.addEventListener('click', (e) => {
    e.stopPropagation();
    if (navLinks.classList.contains('open')) {
      closeMobileMenu();
    } else {
      openMobileMenu();
    }
  });

  // Close menu on link click (excluding dropdown triggers)
  navLinks.querySelectorAll('a').forEach(a => {
    a.addEventListener('click', (e) => {
      if (a.classList.contains('dropdown-trigger')) {
        if (window.innerWidth <= 1024) {
          e.preventDefault();
          const parent = a.parentElement;
          const menu = parent ? parent.querySelector('.dropdown-menu') : null;
          if (parent) parent.classList.toggle('active');
          if (menu) menu.classList.toggle('open');
        }
        return;
      }
      closeMobileMenu();
    });
  });

  // Close menu when tapping outside
  document.addEventListener('click', (e) => {
    if (navLinks.classList.contains('open') && !navLinks.contains(e.target) && !hamburger.contains(e.target)) {
      closeMobileMenu();
    }
  });

  // Close menu on ESC key
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && navLinks.classList.contains('open')) {
      closeMobileMenu();
    }
  });

  // Close menu on window resize > 1024px
  window.addEventListener('resize', () => {
    if (window.innerWidth > 1024 && navLinks.classList.contains('open')) {
      closeMobileMenu();
    }
  });
}

// ── Scroll reveal ──
document.addEventListener('DOMContentLoaded', () => {
  const observerOptions = {
    threshold: 0.01,
    rootMargin: '0px 0px -20px 0px'
  };

  const observer = new IntersectionObserver((entries) => {
    entries.forEach(e => {
      if (e.isIntersecting) {
        e.target.classList.add('visible');
        observer.unobserve(e.target);
      }
    });
  }, observerOptions);

  document.querySelectorAll('.fade-up').forEach(el => observer.observe(el));
});

// ── Counter animation ──
function animateCounters() {
  document.querySelectorAll('.stat-value[data-target]').forEach(el => {
    const target = el.getAttribute('data-target');
    const isNumber = !isNaN(parseInt(target));
    if (!isNumber) { el.textContent = target; return; }
    const num = parseInt(target);
    const suffix = target.replace(String(num), '');
    let start = 0;
    const step = Math.max(1, Math.floor(num / 60));
    const timer = setInterval(() => {
      start += step;
      if (start >= num) { start = num; clearInterval(timer); }
      el.textContent = start.toLocaleString('en-IN') + suffix;
    }, 25);
  });
}
const statsObserver = new IntersectionObserver((entries) => {
  entries.forEach(e => { if (e.isIntersecting) { animateCounters(); statsObserver.unobserve(e.target); } });
}, { threshold: 0.3 });
const statsGrid = document.querySelector('.stats-grid');
if (statsGrid) statsObserver.observe(statsGrid);

// ── Review form ──
const formStars = document.querySelectorAll('.form-star');
const ratingInput = document.getElementById('reviewRating');
let selectedRating = 5;

formStars.forEach((star, i) => {
  star.addEventListener('mouseenter', () => {
    formStars.forEach((s, j) => s.classList.toggle('active', j <= i));
  });
  star.addEventListener('click', () => {
    selectedRating = i + 1;
    if (ratingInput) ratingInput.value = selectedRating;
    formStars.forEach((s, j) => s.classList.toggle('active', j <= i));
  });
});

const starsContainer = document.querySelector('.form-stars');
if (starsContainer) {
  starsContainer.addEventListener('mouseleave', () => {
    formStars.forEach((s, i) => s.classList.toggle('active', i < selectedRating));
  });
}

const reviewForm = document.getElementById('reviewForm');
const formStatus = document.getElementById('formStatus');

if (reviewForm) {
  reviewForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const submitBtn = reviewForm.querySelector('.btn-submit');
    const originalBtnText = submitBtn.innerHTML;
    
    // Get values for local update
    const name = document.getElementById('reviewName').value.trim();
    const email = document.getElementById('reviewEmail').value.trim();
    const role = document.getElementById('reviewRole').value.trim();
    const text = document.getElementById('reviewText').value.trim();
    
    if (!name || !text || !email) {
      alert('Please fill in all required fields.');
      return;
    }

    // Prepare data for Formspree
    const formData = new FormData(reviewForm);
    
    try {
      submitBtn.disabled = true;
      submitBtn.innerHTML = 'Sending...';
      
      const response = await fetch(reviewForm.action, {
        method: reviewForm.method,
        body: formData,
        headers: {
          'Accept': 'application/json'
        }
      });

      if (response.ok) {
        // Success feedback
        if (formStatus) {
          formStatus.textContent = "Thanks! Your review has been sent successfully.";
          formStatus.className = "form-status success";
        }
        
        reviewForm.reset();
        selectedRating = 5;
        if (ratingInput) ratingInput.value = 5;
        formStars.forEach(s => s.classList.add('active'));
        
        setTimeout(() => {
          if (formStatus) formStatus.textContent = "";
        }, 5000);

      } else {
        const data = await response.json();
        if (Object.hasOwn(data, 'errors')) {
          throw new Error(data["errors"].map(error => error["message"]).join(", "));
        } else {
          throw new Error("Oops! There was a problem submitting your form");
        }
      }
    } catch (error) {
      if (formStatus) {
        formStatus.textContent = error.message;
        formStatus.className = "form-status error";
      }
    } finally {
      submitBtn.disabled = false;
      submitBtn.innerHTML = originalBtnText;
    }
  });
}

// ── Custom Cursor (desktop only, with idle sleeping) ──
if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
  const cursorDot = document.querySelector('.cursor-dot');
  const cursorOutline = document.querySelector('.cursor-outline');

  let mouseX = 0, mouseY = 0;
  let outlineX = 0, outlineY = 0;
  let isFirstMove = true;
  let cursorActive = false;

  function runCursorLoop() {
    if (cursorActive) return;
    cursorActive = true;
    requestAnimationFrame(function update() {
      const lerp = 0.2;
      const dx = mouseX - outlineX;
      const dy = mouseY - outlineY;
      outlineX += dx * lerp;
      outlineY += dy * lerp;

      cursorOutline.style.left = `${outlineX}px`;
      cursorOutline.style.top = `${outlineY}px`;

      if (Math.abs(dx) > 0.1 || Math.abs(dy) > 0.1) {
        requestAnimationFrame(update);
      } else {
        cursorActive = false;
      }
    });
  }

  window.addEventListener('mousemove', (e) => {
    mouseX = e.clientX;
    mouseY = e.clientY;

    if (isFirstMove) {
      isFirstMove = false;
      cursorDot.style.opacity = '1';
      cursorOutline.style.opacity = '1';
      outlineX = mouseX;
      outlineY = mouseY;
    }

    cursorDot.style.left = `${mouseX}px`;
    cursorDot.style.top = `${mouseY}px`;
    runCursorLoop();
  }, { passive: true });

  // Cursor Hover Effects (Delegation)
  let isHovering = false;
  document.addEventListener('mouseover', (e) => {
    const shouldHover = !!e.target.closest('a, button, img, .feature-card, .team-card, .review-card, .form-star, .stat-card, .winner-card, .edition-badge');
    
    if (shouldHover !== isHovering) {
      isHovering = shouldHover;
      if (isHovering) {
        document.body.classList.add('cursor-hover');
      } else {
        document.body.classList.remove('cursor-hover');
      }
    }
  });
}

// ── Smooth scroll for CTA buttons ──
document.querySelectorAll('a[href^="#"]').forEach(a => {
  a.addEventListener('click', (e) => {
    const target = document.querySelector(a.getAttribute('href'));
    if (target) { e.preventDefault(); target.scrollIntoView({ behavior: 'smooth' }); }
  });
});

// ── Show More Team Members ──
const showMoreBtn = document.getElementById('showMoreBtn');
if (showMoreBtn) {
  showMoreBtn.addEventListener('click', () => {
    const hiddenCards = document.querySelectorAll('.team-card.hidden-card');
    hiddenCards.forEach(card => {
      card.classList.remove('hidden-card');
      card.classList.add('visible'); // Trigger fade-up
    });
    showMoreBtn.parentElement.style.display = 'none';
  });
}

// ── Feature Cards Mouse Effect (desktop with hover only, cached rect) ──
if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
  const featureCards = document.querySelectorAll('.feature-card');
  featureCards.forEach(card => {
    let rect = null;
    let frameId = null;

    card.addEventListener('mouseenter', () => {
      rect = card.getBoundingClientRect();
    });

    card.addEventListener('mousemove', (e) => {
      if (!rect) rect = card.getBoundingClientRect();
      const clientX = e.clientX;
      const clientY = e.clientY;

      if (!frameId) {
        frameId = requestAnimationFrame(() => {
          const x = clientX - rect.left;
          const y = clientY - rect.top;
          
          card.style.setProperty('--mouse-x', `${x}px`);
          card.style.setProperty('--mouse-y', `${y}px`);
          
          const centerX = rect.width / 2;
          const centerY = rect.height / 2;
          const rotateX = (centerY - y) / 14;
          const rotateY = (x - centerX) / 14;
          const moveX = (x - centerX) / 16;
          const moveY = (y - centerY) / 16;
          
          card.style.transform = `translate(${moveX}px, ${moveY - 8}px) scale(1.03) perspective(1000px) rotateX(${rotateX}deg) rotateY(${rotateY}deg)`;
          frameId = null;
        });
      }
    }, { passive: true });
    
    card.addEventListener('mouseleave', () => {
      if (frameId) {
        cancelAnimationFrame(frameId);
        frameId = null;
      }
      rect = null;
      card.style.transform = '';
    });
  });
}

// ── Team Card Image Loading & Fallback Resilience ──
function getInitialsAvatar(name) {
  const parts = (name || 'NexCell Member').trim().split(/\s+/).filter(Boolean);
  const initials = parts.length > 1
    ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
    : (parts[0] ? parts[0].slice(0, 2).toUpperCase() : 'NC');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 720" width="560" height="720">
    <defs>
      <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#0b0f1d"/>
        <stop offset="50%" stop-color="#111936"/>
        <stop offset="100%" stop-color="#070a14"/>
      </linearGradient>
      <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#4a7cff"/>
        <stop offset="100%" stop-color="#00d2ff"/>
      </linearGradient>
      <radialGradient id="cg" cx="50%" cy="45%" r="50%">
        <stop offset="0%" stop-color="rgba(74,124,255,0.25)"/>
        <stop offset="100%" stop-color="rgba(74,124,255,0)"/>
      </radialGradient>
    </defs>
    <rect width="100%" height="100%" fill="url(#bg)"/>
    <circle cx="280" cy="320" r="160" fill="url(#cg)"/>
    <circle cx="280" cy="320" r="100" fill="none" stroke="url(#g)" stroke-width="3" stroke-dasharray="6 4" opacity="0.6"/>
    <circle cx="280" cy="320" r="92" fill="#0d142b" stroke="rgba(74,124,255,0.3)" stroke-width="2"/>
    <text x="280" y="345" font-family="-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif" font-size="64" font-weight="800" fill="#ffffff" text-anchor="middle" letter-spacing="2">${initials}</text>
    <text x="280" y="470" font-family="-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif" font-size="16" font-weight="600" fill="#88a0db" text-anchor="middle" letter-spacing="3">NEXCELL MEMBER</text>
  </svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

function initTeamImages() {
  const teamCards = document.querySelectorAll('.team-card');
  teamCards.forEach(card => {
    const img = card.querySelector('img');
    if (!img) return;
    const nameEl = card.querySelector('.team-name');
    const memberName = nameEl ? nameEl.textContent.trim() : '';

    const markLoaded = () => img.classList.add('is-loaded');

    const handleImgResult = () => {
      // If ImgBB served the 180x180 "Image Not Found" error graphic
      if (img.naturalWidth === 180 && img.naturalHeight === 180) {
        img.src = getInitialsAvatar(memberName);
      }
      markLoaded();
    };

    if (img.complete && img.naturalWidth > 0) {
      handleImgResult();
    } else {
      img.addEventListener('load', handleImgResult, { once: true });
      img.addEventListener('error', () => {
        img.src = getInitialsAvatar(memberName);
        markLoaded();
      }, { once: true });
    }
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initTeamImages);
} else {
  initTeamImages();
}

// ── Dynamic Content Hydration from Admin Data ──
async function syncSiteData() {
  let data = null;
  const local = localStorage.getItem('nexcell_site_data');
  if (local) {
    try { data = JSON.parse(local); } catch (e) {}
  }

  if (!data) {
    try {
      const res = await fetch('data/site-content.json?v=' + Date.now());
      if (res.ok) data = await res.json();
    } catch (e) {}
  }

  if (!data) return;

  // 1. Sync live top announcements
  if (data.announcements && data.announcements.length > 0) {
    const halves = document.querySelectorAll('.top-announcement-strip .announcement-half');
    halves.forEach(half => {
      const groups = half.querySelectorAll('.announcement-group');
      groups.forEach(grp => {
        let itemsHtml = '';
        data.announcements.forEach((text) => {
          itemsHtml += `
            <div class="strip-item">
              <svg class="strip-icon" width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
              <span>${text}</span>
            </div>
            <svg class="strip-sep-icon" width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
          `;
        });
        grp.innerHTML = itemsHtml;
      });
    });
  }

  // 2. Sync Hero section
  if (data.hero) {
    const h = data.hero;
    const badge = document.querySelector('.manifesto-pill span');
    if (badge && h.manifesto_badge) badge.textContent = h.manifesto_badge;

    const highlight = document.querySelector('.hero-title .highlight-acid');
    if (highlight && h.title_highlight) highlight.textContent = h.title_highlight;

    const heroDesc = document.querySelector('.hero-desc');
    if (heroDesc && h.description) heroDesc.textContent = h.description;

    const heroImg = document.querySelector('.flat-photo-frame img');
    if (heroImg && h.image) heroImg.src = h.image;

    const stickerTop = document.querySelector('.sticker-top-right span');
    if (stickerTop && h.sticker_top) stickerTop.textContent = h.sticker_top;

    const stickerBottom = document.querySelector('.sticker-bottom-left span:last-child');
    if (stickerBottom && h.sticker_bottom) stickerBottom.textContent = h.sticker_bottom;
  }

  // 3. Sync Winners Podium images and names
  if (data.winners && data.winners.length > 0) {
    const winnerCards = document.querySelectorAll('.winner-card');
    data.winners.forEach((w, i) => {
      let card = null;
      if (w.tier === 'gold') card = document.querySelector('.winner-card.winner-gold');
      else if (w.tier === 'silver') card = document.querySelector('.winner-card.winner-silver');
      else if (w.tier === 'bronze') card = document.querySelector('.winner-card.winner-bronze');
      
      if (!card && winnerCards[i]) card = winnerCards[i];
      if (card) {
        const img = card.querySelector('img');
        if (img && w.image) img.src = w.image;
        const nameEl = card.querySelector('.winner-name');
        if (nameEl && w.team_name) nameEl.textContent = w.team_name;
      }
    });
  }

  // 4. Sync Lookback gallery
  if (data.gallery && data.gallery.length > 0) {
    const sliders = document.querySelectorAll('.lookback-slider');
    sliders.forEach(slider => {
      const existingImgs = slider.querySelectorAll('.lookback-img img');
      data.gallery.forEach((photo, idx) => {
        if (existingImgs[idx]) {
          existingImgs[idx].src = photo;
        }
      });
    });
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', syncSiteData);
} else {
  syncSiteData();
}

// ═══════════════════════════════════════════════════════════════
// ── 3D COIN ENHANCED REFLECTIONS & POLISHED MIRROR SHINE ──
// ═══════════════════════════════════════════════════════════════
// ── 3D COIN ENHANCED REFLECTIONS & POLISHED MIRROR SHINE ──
// ═══════════════════════════════════════════════════════════════
const heroCoinViewer = document.getElementById('nexcellCoin3D');
const modalCoinViewer = document.getElementById('coinModalViewer');

function applyPolishedMaterials(viewer) {
  if (!viewer) return;
  const enhance = () => {
    const model = viewer.model;
    if (model && model.materials) {
      model.materials.forEach(mat => {
        const pbr = mat.pbrMetallicRoughness;
        if (pbr) {
          const name = mat.name || '';
          if (name.includes('Silver')) {
            pbr.setMetallicFactor(0.98);
            pbr.setRoughnessFactor(0.06);
          } else if (name.includes('Outer') || name.includes('Recess')) {
            pbr.setMetallicFactor(0.78);
            pbr.setRoughnessFactor(0.14);
          } else if (name.includes('Gradient')) {
            pbr.setMetallicFactor(0.70);
            pbr.setRoughnessFactor(0.10);
          }
        }
      });
    }
  };

  viewer.addEventListener('load', enhance);
  if (viewer.model) {
    enhance();
  }
}

if (heroCoinViewer) applyPolishedMaterials(heroCoinViewer);
if (modalCoinViewer) applyPolishedMaterials(modalCoinViewer);

// ═══════════════════════════════════════════════════════════════
// ── 3D COIN HOVER PAUSE & FULLSCREEN VIEWPORT MODAL ──
// ═══════════════════════════════════════════════════════════════
const heroCoinWrapper = document.getElementById('heroCoinWrapper');
const coinModal = document.getElementById('coinModal');
const closeCoinModalBtn = document.getElementById('closeCoinModalBtn');
const coinModalBackdrop = document.getElementById('coinModalBackdrop');

// 1. Mouse hover pause & resume on Hero Coin
if (heroCoinViewer) {
  heroCoinViewer.addEventListener('mouseenter', () => {
    heroCoinViewer.autoRotate = false;
  });
  heroCoinViewer.addEventListener('mouseleave', () => {
    heroCoinViewer.autoRotate = true;
  });
}

// 2. Open / Close Modal Functions
function openCoinModal() {
  if (!coinModal) return;
  // Sync camera orbit from hero coin so the transition looks seamless
  if (heroCoinViewer && modalCoinViewer && heroCoinViewer.cameraOrbit) {
    modalCoinViewer.cameraOrbit = heroCoinViewer.cameraOrbit;
  }
  coinModal.classList.add('active');
  coinModal.setAttribute('aria-hidden', 'false');
  document.body.classList.add('coin-modal-open');
}

function closeCoinModal() {
  if (!coinModal) return;
  coinModal.classList.remove('active');
  coinModal.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('coin-modal-open');
}

// 3. Click detection for Hero Coin (distinguishes quick click from drag)
if (heroCoinWrapper) {
  let startX = 0;
  let startY = 0;
  let startTime = 0;

  heroCoinWrapper.addEventListener('pointerdown', (e) => {
    startX = e.clientX;
    startY = e.clientY;
    startTime = Date.now();
  });

  heroCoinWrapper.addEventListener('pointerup', (e) => {
    const diffX = Math.abs(e.clientX - startX);
    const diffY = Math.abs(e.clientY - startY);
    const timeDiff = Date.now() - startTime;
    // If movement is under 8px and click duration under 350ms, open modal
    if (diffX < 8 && diffY < 8 && timeDiff < 350) {
      openCoinModal();
    }
  });

  // Also support direct click on any hint element inside wrapper
  const clickHint = heroCoinWrapper.querySelector('.coin-click-hint');
  if (clickHint) {
    clickHint.addEventListener('click', (e) => {
      e.stopPropagation();
      openCoinModal();
    });
  }
}

const openHeroCoinBtn = document.getElementById('openHeroCoinBtn');
if (openHeroCoinBtn) {
  openHeroCoinBtn.addEventListener('click', () => {
    openCoinModal();
  });
}

// 4. Modal Close Triggers
if (closeCoinModalBtn) {
  closeCoinModalBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    closeCoinModal();
  });
}

// Click anywhere on overlay or backdrop to close
if (coinModal) {
  coinModal.addEventListener('click', (e) => {
    if (e.target.closest('#closeCoinModalBtn')) return;
    if (!e.target.closest('#coinModalViewer')) {
      closeCoinModal();
    }
  });
}

if (coinModalBackdrop) {
  coinModalBackdrop.addEventListener('click', (e) => {
    e.stopPropagation();
    closeCoinModal();
  });
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && coinModal && coinModal.classList.contains('active')) {
    closeCoinModal();
  }
});

// 5. Modal Viewer Hover, Drag & Click-Outside Mesh Detection
if (modalCoinViewer) {
  let modalDownX = 0;
  let modalDownY = 0;
  let modalDownTime = 0;

  modalCoinViewer.addEventListener('pointerdown', (e) => {
    modalDownX = e.clientX;
    modalDownY = e.clientY;
    modalDownTime = Date.now();
  });

  modalCoinViewer.addEventListener('pointerup', (e) => {
    const moveDist = Math.hypot(e.clientX - modalDownX, e.clientY - modalDownY);
    const elapsed = Date.now() - modalDownTime;

    // If dragging to inspect / rotate the 3D model, keep modal active
    if (moveDist > 6 || elapsed > 350) {
      return;
    }

    // It was a stationary click inside the viewer!
    // Check if clicked outside the 3D coin mesh using model-viewer raycast
    if (typeof modalCoinViewer.positionAndNormalFromPoint === 'function') {
      try {
        const rect = modalCoinViewer.getBoundingClientRect();
        const hit = modalCoinViewer.positionAndNormalFromPoint(e.clientX - rect.left, e.clientY - rect.top);
        if (!hit) {
          // Clicked on transparent empty space outside the coin mesh!
          closeCoinModal();
        }
      } catch (err) {
        // Fallback: do nothing if method is not supported
      }
    }
  });

  modalCoinViewer.addEventListener('mouseenter', () => {
    modalCoinViewer.autoRotate = false;
  });
  modalCoinViewer.addEventListener('mouseleave', () => {
    modalCoinViewer.autoRotate = true;
  });
}

// ═══════════════════════════════════════════════════════════════
// ── 3D CURSOR INTERACTION BURST ──
// ═══════════════════════════════════════════════════════════════
document.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return; // Left click only
  const burst = document.createElement('div');
  burst.className = 'cursor-3d-burst';
  burst.style.left = `${e.clientX}px`;
  burst.style.top = `${e.clientY}px`;
  document.body.appendChild(burst);
  burst.addEventListener('animationend', () => {
    burst.remove();
  }, { once: true });
});

// ═══════════════════════════════════════════════════════════════
// ── REGISTER MODAL & SUPABASE OAUTH (GOOGLE & GITHUB ONLY) ──
// ═══════════════════════════════════════════════════════════════
(function initHomeRegisterAuth() {
  const modal = document.getElementById('registerModal');
  const backdrop = document.getElementById('registerModalBackdrop');
  const closeBtn = document.getElementById('closeRegisterModalBtn');
  const triggers = document.querySelectorAll('[data-register-trigger]');
  const actionsWrap = document.getElementById('homeRegActions');
  const subtitleEl = document.getElementById('homeRegSubtitle');
  const statusEl = document.getElementById('homeRegStatus');
  if (!modal || !triggers.length) return;

  let sbClient = null;
  let sbReady = false;
  let currentUser = null;

  async function initClient() {
    if (sbReady) return;
    sbReady = true;
    try {
      const res = await fetch('/api/auth/config');
      const cfg = res.ok ? await res.json() : {};
      if (cfg.configured && cfg.url && cfg.anonKey && window.supabase?.createClient) {
        sbClient = window.supabase.createClient(cfg.url, cfg.anonKey, {
          auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
        });
        const { data } = await sbClient.auth.getSession();
        currentUser = data?.session?.user || null;
        if (currentUser) renderSignedInState();
      }
    } catch (_) {}
  }

  function renderSignedInState() {
    if (!currentUser || !actionsWrap) return;
    const email = currentUser.email || currentUser.user_metadata?.email || 'Verified Account';
    if (subtitleEl) subtitleEl.textContent = `Signed in as ${email}. Open your Member Dashboard to browse events, form teams, and submit projects.`;
    actionsWrap.innerHTML = `
      <a href="/dashboard" class="nx-reg-oauth-btn google" style="text-decoration: none; background: #9be564; color: #061431; border-color: #9be564;">
        <span>Open Member Dashboard →</span>
      </a>
      <a href="/dashboard/events" class="nx-reg-oauth-btn github" style="text-decoration: none;">
        <span>Browse Events →</span>
      </a>
      <button type="button" class="nx-reg-oauth-btn github" id="homeSignOutBtn">
        <span>Sign Out</span>
      </button>
    `;
    document.getElementById('homeSignOutBtn')?.addEventListener('click', async () => {
      try { await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' }); } catch (_) {}
      if (sbClient) await sbClient.auth.signOut();
      window.location.reload();
    });
  }

  function openRegisterModal(e) {
    if (e) e.preventDefault();
    initClient();
    modal.classList.add('active');
    modal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
  }

  function closeRegisterModal() {
    modal.classList.remove('active');
    modal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
  }

  triggers.forEach((btn) => btn.addEventListener('click', openRegisterModal));
  closeBtn?.addEventListener('click', closeRegisterModal);
  backdrop?.addEventListener('click', closeRegisterModal);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal.classList.contains('active')) closeRegisterModal();
  });

  document.querySelectorAll('[data-home-oauth]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const provider = btn.dataset.homeOauth;
      if (provider !== 'google' && provider !== 'github') return;
      await initClient();
      if (!sbClient) {
        if (statusEl) statusEl.textContent = 'Authentication keys are not configured yet.';
        return;
      }
      const { error } = await sbClient.auth.signInWithOAuth({
        provider,
        options: { redirectTo: window.location.origin + '/register?return_to=' + encodeURIComponent('/dashboard') }
      });
      if (error && statusEl) statusEl.textContent = error.message;
    });
  });

  initClient();
})();

// ═══════════════════════════════════════════════════════════════
// ── NAVBAR AUTH STATE — Dashboard, Notifications & Profile Dropdowns ──
// ═══════════════════════════════════════════════════════════════
// ── NAVBAR AUTHENTICATION STATE & DROPDOWNS ──
// Before login: ONLY Register button is visible.
// After login: Register button disappears; Dashboard, Notifications, and Profile buttons appear.
// ═══════════════════════════════════════════════════════════════
(function initNavAuthState() {
  const regBtn          = document.getElementById('navRegisterBtn');
  const dashBtn         = document.getElementById('navDashBtn');
  const notifWrap       = document.getElementById('navNotifWrap');
  const profileWrap     = document.getElementById('navProfileWrap');
  const mobileRegLi     = document.getElementById('mobileRegisterLi');
  const mobileDashLi    = document.getElementById('mobileDashLi');

  const notifBtn        = document.getElementById('navNotifBtn');
  const notifDropdown   = document.getElementById('notifDropdown');
  const profileBtn      = document.getElementById('navProfileBtn');
  const profileDropdown = document.getElementById('profileDropdown');
  const profileInit     = document.getElementById('navProfileInitials');
  const popoverAvatar   = document.getElementById('popoverAvatar');
  const popoverName     = document.getElementById('popoverName');
  const popoverEmail    = document.getElementById('popoverEmail');
  const popoverRole     = document.getElementById('popoverRole');
  const popoverCoins    = document.getElementById('popoverCoins');
  const popoverAuthBtn  = document.getElementById('popoverSignOutBtn');
  const popoverAuthText = document.getElementById('popoverAuthBtnText');
  const regModal        = document.getElementById('registerModal');

  // Toggle notification dropdown
  if (notifBtn && notifDropdown) {
    notifBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (profileDropdown) profileDropdown.style.display = 'none';
      const isOpen = notifDropdown.style.display === 'block';
      notifDropdown.style.display = isOpen ? 'none' : 'block';
    });
  }

  // Toggle profile dropdown
  if (profileBtn && profileDropdown) {
    profileBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (notifDropdown) notifDropdown.style.display = 'none';
      const isOpen = profileDropdown.style.display === 'block';
      profileDropdown.style.display = isOpen ? 'none' : 'block';
    });
  }

  // Close dropdowns on outside click
  document.addEventListener('click', (e) => {
    if (notifDropdown && !notifDropdown.contains(e.target) && e.target !== notifBtn) {
      notifDropdown.style.display = 'none';
    }
    if (profileDropdown && !profileDropdown.contains(e.target) && e.target !== profileBtn) {
      profileDropdown.style.display = 'none';
    }
  });

  let currentUser = null;
  let sbClient = null;

  function setAuthStateUI(isLoggedIn) {
    if (isLoggedIn) {
      // User is authenticated:
      // Hide Register button
      if (regBtn) regBtn.style.display = 'none';
      if (mobileRegLi) mobileRegLi.style.display = 'none';
      // Show Dashboard, Notification, and Profile buttons
      if (dashBtn) dashBtn.style.display = 'inline-flex';
      if (notifWrap) notifWrap.style.display = 'inline-flex';
      if (profileWrap) profileWrap.style.display = 'inline-flex';
      if (mobileDashLi) mobileDashLi.style.display = 'block';
    } else {
      // User is guest (before registration/login):
      // Show ONLY Register button
      if (regBtn) regBtn.style.display = 'inline-flex';
      if (mobileRegLi) mobileRegLi.style.display = 'block';
      // Hide Dashboard, Notification, and Profile buttons
      if (dashBtn) dashBtn.style.display = 'none';
      if (notifWrap) notifWrap.style.display = 'none';
      if (profileWrap) profileWrap.style.display = 'none';
      if (mobileDashLi) mobileDashLi.style.display = 'none';
    }
  }

  async function checkSession() {
    try {
      // 1. Try server-side session cookie first
      let res = await fetch('/api/auth/me', { credentials: 'include' });
      let data = res.ok ? await res.json() : null;

      // 2. If cookie session not found, check Supabase JS local session
      if (!data || !data.ok) {
        const cfgRes = await fetch('/api/auth/config');
        if (cfgRes.ok) {
          const cfg = await cfgRes.json();
          if (cfg.configured && cfg.url && cfg.anonKey && window.supabase?.createClient) {
            sbClient = window.supabase.createClient(cfg.url, cfg.anonKey, {
              auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
            });
            const { data: sData } = await sbClient.auth.getSession();
            if (sData?.session?.access_token) {
              // Exchange Supabase token for server cookie session
              await fetch('/api/auth/oauth-callback', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify({
                  provider: sData.session.user?.app_metadata?.provider || 'google',
                  access_token: sData.session.access_token
                })
              });
              res = await fetch('/api/auth/me', { credentials: 'include' });
              data = res.ok ? await res.json() : null;
            }
          }
        }
      }

      if (data && data.ok) {
        currentUser = data.user || data;
        const name = currentUser.full_name || currentUser.name || currentUser.email || 'Member';
        const initials = name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2) || 'NX';

        if (profileInit) profileInit.textContent = initials;
        if (popoverAvatar) popoverAvatar.textContent = initials;
        if (popoverName) popoverName.textContent = name;
        if (popoverEmail) popoverEmail.textContent = currentUser.email || '';
        if (popoverRole) popoverRole.textContent = (currentUser.role || 'VENTURE CELL').toUpperCase();
        if (popoverCoins) popoverCoins.textContent = (currentUser.nexcoin_balance || 0) + ' NX';
        if (popoverAuthText) popoverAuthText.textContent = 'Sign Out';

        setAuthStateUI(true);
      } else {
        // Guest mode
        currentUser = null;
        if (profileInit) profileInit.textContent = 'NX';
        if (popoverAvatar) popoverAvatar.textContent = 'NX';
        if (popoverName) popoverName.textContent = 'Guest Member';
        if (popoverEmail) popoverEmail.textContent = 'Sign in to access your portal';
        if (popoverRole) popoverRole.textContent = 'EXPLORER';
        if (popoverCoins) popoverCoins.textContent = '0 NX';
        if (popoverAuthText) popoverAuthText.textContent = 'Sign In / Register';

        setAuthStateUI(false);
      }
    } catch (err) {
      console.warn('[Navbar] Auth check notice:', err);
      setAuthStateUI(false);
    }
  }

  // Handle Auth Button Click in popover (Sign Out if logged in, Open Register modal if guest)
  if (popoverAuthBtn) {
    popoverAuthBtn.addEventListener('click', async () => {
      if (currentUser) {
        try {
          await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
        } catch (_) {}
        if (sbClient) {
          try { await sbClient.auth.signOut(); } catch (_) {}
        }
        window.location.reload();
      } else {
        // Open registration/login modal
        if (profileDropdown) profileDropdown.style.display = 'none';
        if (regModal) {
          regModal.classList.add('active');
          regModal.setAttribute('aria-hidden', 'false');
          document.body.style.overflow = 'hidden';
        } else {
          window.location.href = '/register';
        }
      }
    });
  }

  // Initialize immediately to avoid layout flash
  setAuthStateUI(false);
  checkSession();
})();

// ═══════════════════════════════════════════════════════════════
// ── 900MS NEO-BRUTALIST CRIME SCENE BARRICADE INTRO (FORNEXCELL) ──
// ═══════════════════════════════════════════════════════════════
(function initNexCellCrimeTapeIntro() {
  const curtain = document.getElementById('nxIntroCurtain');
  if (!curtain) return;

  const giantName = document.getElementById('introGiantName');
  const skipBtn   = document.getElementById('nxIntroSkipBtn');

  // Exact angles and retraction trajectories from fornexcell
  const tapeConfigs = [
    { id: 'nxTape1', baseY: -65, angle: 6,    dirSign: -1 }, // Slanted +6deg  -> Retracts to Top-Left (-X, -Y)
    { id: 'nxTape2', baseY: 45,  angle: -7,   dirSign: -1 }, // Slanted -7deg  -> Retracts to Bottom-Left (-X, +Y)
    { id: 'nxTape3', baseY: -10, angle: 3.5,  dirSign: 1 },  // Slanted +3.5deg -> Retracts to Bottom-Right (+X, +Y)
    { id: 'nxTape4', baseY: 20,  angle: -4.5, dirSign: 1 },  // Slanted -4.5deg -> Retracts to Top-Right (+X, -Y)
    { id: 'nxTape5', baseY: 80,  angle: 8,    dirSign: -1 }  // Slanted +8deg  -> Retracts to Top-Left (-X, -Y)
  ];

  const tapes = tapeConfigs.map(cfg => {
    return { el: document.getElementById(cfg.id), cfg };
  }).filter(t => t.el);

  let isFinished = false;
  let timerHold = null;
  let timerRetract = null;
  let timerCleanup = null;

  function getTravelDistance() {
    return Math.max(window.innerWidth * 1.85, 2600);
  }

  function finishIntro(immediate) {
    if (isFinished) return;
    isFinished = true;
    clearTimeout(timerHold);
    clearTimeout(timerRetract);
    clearTimeout(timerCleanup);

    if (immediate) {
      curtain.classList.add('nx-intro-finished');
      document.body.style.overflow = '';
      return;
    }

    // Pull back tapes along their exact collinear angle vectors in opposite directions
    const travelDistance = getTravelDistance();
    tapes.forEach(({ el, cfg }) => {
      const rad = (cfg.angle * Math.PI) / 180;
      const move = cfg.dirSign * travelDistance;
      const x = move * Math.cos(rad);
      const y = cfg.baseY + (move * Math.sin(rad));
      el.style.transition = 'transform 0.48s cubic-bezier(0.7, 0, 0.84, 0), opacity 0.35s ease';
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${cfg.angle}deg)`;
      el.style.opacity = '0';
    });

    if (giantName) {
      giantName.style.transition = 'transform 0.5s ease-out, opacity 0.4s ease-out';
      giantName.style.transform = 'scale(1.06)';
      giantName.style.opacity = '0';
    }

    // Fade out curtain background
    timerRetract = setTimeout(() => {
      curtain.classList.add('nx-intro-exiting');
    }, 180);

    // Final removal after animation completes
    timerCleanup = setTimeout(() => {
      curtain.classList.add('nx-intro-finished');
      document.body.style.overflow = '';
    }, 550);
  }

  function startIntro() {
    // Lock scroll during intro
    document.body.style.overflow = 'hidden';

    const travelDistance = getTravelDistance();

    // 1. Position tapes at initial offscreen coordinates along angle
    tapes.forEach(({ el, cfg }) => {
      const rad = (cfg.angle * Math.PI) / 180;
      const startMove = -cfg.dirSign * travelDistance * 0.75;
      const startX = startMove * Math.cos(rad);
      const startY = cfg.baseY + (startMove * Math.sin(rad));
      el.style.transition = 'none';
      el.style.transform = `translate3d(${startX.toFixed(1)}px, ${startY.toFixed(1)}px, 0) rotate(${cfg.angle}deg)`;
      el.style.opacity = '0';
    });

    // 2. High-velocity entrance slam
    requestAnimationFrame(() => {
      tapes.forEach(({ el, cfg }, index) => {
        const delay = index * 28; // Rapid staggered slam
        setTimeout(() => {
          if (isFinished) return;
          el.style.transition = 'transform 0.38s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.22s ease';
          el.style.transform = `translate3d(0px, ${cfg.baseY}px, 0) rotate(${cfg.angle}deg)`;
          el.style.opacity = '1';
        }, delay);
      });
    });

    // 3. 900ms intro duration requested by user: hold for 900ms then trigger pull-back
    timerHold = setTimeout(() => {
      finishIntro(false);
    }, 900);
  }

  // Skip button click
  if (skipBtn) {
    skipBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      finishIntro(true);
    });
  }

  // Click on curtain to skip
  curtain.addEventListener('click', () => finishIntro(false));

  // Escape or Spacebar to fast-skip
  document.addEventListener('keydown', (e) => {
    if ((e.key === 'Escape' || e.key === ' ') && !isFinished) {
      finishIntro(true);
    }
  });

  // Start immediately
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startIntro);
  } else {
    startIntro();
  }
})();

