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
    threshold: 0.1,
    rootMargin: '0px 0px -50px 0px'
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
