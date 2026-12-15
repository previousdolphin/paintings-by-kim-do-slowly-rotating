/* ============================================================
   KIM — CIRCLES
   WebGL (three.js) circle field: ambient drift + rotation,
   plus a spring-damped drag-and-fling interaction, driven by
   pointer and keyboard. Degrades to a static CSS fallback if
   three.js is unavailable or fails to initialize.
   ============================================================ */

(function () {
  'use strict';

  if (typeof THREE === 'undefined') {
    // three.js failed to load from the CDN — the static fallback
    // circle field in the HTML/CSS already stands on its own.
    return;
  }

  const stage = document.getElementById('stage');
  const canvas = document.getElementById('webglCanvas');
  const fallbackField = document.getElementById('circleField');
  const proxyContainer = document.getElementById('circleProxies');

  if (!stage || !canvas || !fallbackField || !proxyContainer) return;

  const prefersReduced = window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  try {
    // ---- Renderer / scene / camera -----------------------------------
    const renderer = new THREE.WebGLRenderer({
      canvas: canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'low-power'
    });
    renderer.setClearColor(0x000000, 0);
    if (THREE.sRGBEncoding) renderer.outputEncoding = THREE.sRGBEncoding;

    const scene = new THREE.Scene();

    let width = window.innerWidth;
    let height = window.innerHeight;
    let minDim = Math.min(width, height);

    // Pixel-space orthographic camera: world X/Y map 1:1 to CSS pixels,
    // with Y measured upward from the bottom of the viewport.
    const camera = new THREE.OrthographicCamera(0, width, height, 0, -1000, 1000);
    camera.position.set(0, 0, 100);

    function applySize() {
      width = window.innerWidth;
      height = window.innerHeight;
      minDim = Math.min(width, height);
      camera.left = 0;
      camera.right = width;
      camera.top = height;
      camera.bottom = 0;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height, false);
    }
    applySize();

    // ---- Textures ------------------------------------------------------
    const loader = new THREE.TextureLoader();
    loader.crossOrigin = 'anonymous';

    const texA = loader.load(
      'https://pub-b8be2d42a56f45ea932b63dd513a009c.r2.dev/u/5d6qfpzfwi1xz0b/4f5aebfc8956eda1-IMG_9325.png'
    );
    const texB = loader.load(
      'https://pub-b8be2d42a56f45ea932b63dd513a009c.r2.dev/u/5d6qfpzfwi1xz0b/a76236d94aee594d-IMG_9325.png'
    );
    [texA, texB].forEach((t) => {
      t.wrapS = THREE.ClampToEdgeWrapping;
      t.wrapT = THREE.ClampToEdgeWrapping;
      if (THREE.sRGBEncoding) t.encoding = THREE.sRGBEncoding;
    });

    // ---- Circle configuration: clustered near the screen's center -----
    const motionScale = prefersReduced ? 0.3 : 1;
    const rotScale = prefersReduced ? 0.25 : 1;

    const configs = [
      {
        label: 'one', texture: texA, z: 4,
        homeXFrac: 0.46, homeYFrac: 0.49, sizeFrac: 0.40,
        ampXFrac: 0.045 * motionScale, ampYFrac: 0.035 * motionScale,
        freq: 0.18, phase: 0.0, rotSpeed: 0.10 * rotScale, tiltDeg: -4,
        repeat: [0.62, 0.62], offset: [0.18, 0.22]
      },
      {
        label: 'two', texture: texB, z: 3,
        homeXFrac: 0.58, homeYFrac: 0.56, sizeFrac: 0.33,
        ampXFrac: 0.05 * motionScale, ampYFrac: 0.04 * motionScale,
        freq: 0.22, phase: 1.6, rotSpeed: -0.14 * rotScale, tiltDeg: 9,
        repeat: [0.46, 0.46], offset: [0.4, 0.34]
      },
      {
        label: 'three', texture: texA, z: 2,
        homeXFrac: 0.42, homeYFrac: 0.37, sizeFrac: 0.27,
        ampXFrac: 0.04 * motionScale, ampYFrac: 0.05 * motionScale,
        freq: 0.16, phase: 3.1, rotSpeed: 0.17 * rotScale, tiltDeg: -11,
        repeat: [0.5, 0.5], offset: [0.26, 0.46]
      },
      {
        label: 'four', texture: texB, z: 1,
        homeXFrac: 0.60, homeYFrac: 0.40, sizeFrac: 0.21,
        ampXFrac: 0.055 * motionScale, ampYFrac: 0.045 * motionScale,
        freq: 0.25, phase: 4.6, rotSpeed: -0.2 * rotScale, tiltDeg: 15,
        repeat: [0.4, 0.4], offset: [0.48, 0.18]
      }
    ];

    const geometry = new THREE.CircleGeometry(1, 64);

    const states = configs.map((cfg) => {
      const material = new THREE.MeshBasicMaterial({ map: cfg.texture });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.z = cfg.z;
      scene.add(mesh);

      cfg.texture.repeat.set(cfg.repeat[0], cfg.repeat[1]);
      cfg.texture.offset.set(cfg.offset[0], cfg.offset[1]);

      return {
        cfg: cfg,
        mesh: mesh,
        radius: cfg.sizeFrac * minDim * 0.5,
        currentScale: cfg.sizeFrac * minDim * 0.5,
        tiltRad: (cfg.tiltDeg * Math.PI) / 180,
        offsetX: 0, offsetY: 0,
        velX: 0, velY: 0,
        ambX: 0, ambY: 0,
        dragging: false,
        pointerId: null,
        hovered: false,
        lastPX: 0, lastPY: 0, lastT: 0,
        proxyEl: null
      };
    });

    // ---- Keyboard-accessible proxy buttons ------------------------------
    states.forEach((s) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'circle-proxy';
      btn.setAttribute(
        'aria-label',
        'Painting circle ' + s.cfg.label + ' — press Enter to flick it, or use the arrow keys to nudge it.'
      );
      proxyContainer.appendChild(btn);
      s.proxyEl = btn;

      btn.addEventListener('click', () => {
        applyImpulse(s, (Math.random() - 0.5) * 600, (Math.random() - 0.5) * 600);
      });

      btn.addEventListener('keydown', (e) => {
        const step = 260;
        let handled = true;
        switch (e.key) {
          case 'ArrowUp': applyImpulse(s, 0, step); break;
          case 'ArrowDown': applyImpulse(s, 0, -step); break;
          case 'ArrowLeft': applyImpulse(s, -step, 0); break;
          case 'ArrowRight': applyImpulse(s, step, 0); break;
          default: handled = false;
        }
        if (handled) e.preventDefault();
      });
    });

    function applyImpulse(state, vx, vy) {
      state.velX += vx;
      state.velY += vy;
    }

    // ---- Spring-damper constants ----------------------------------------
    const SPRING_K = prefersReduced ? 45 : 70;
    const SPRING_C = prefersReduced ? 28 : 12;
    const MAX_RELEASE_SPEED = prefersReduced ? 600 : 1400;

    // ---- Pointer interaction ---------------------------------------------
    let activeDrag = null;
    let topZ = 10;

    function worldFromEvent(e) {
      const rect = canvas.getBoundingClientRect();
      return {
        x: e.clientX - rect.left,
        y: height - (e.clientY - rect.top)
      };
    }

    function findCircleAt(x, y) {
      let best = null;
      states.forEach((s) => {
        const dx = x - s.mesh.position.x;
        const dy = y - s.mesh.position.y;
        const dist = Math.hypot(dx, dy);
        const hitR = Math.max(s.radius, 22);
        if (dist <= hitR) {
          if (!best || s.mesh.position.z > best.mesh.position.z) best = s;
        }
      });
      return best;
    }

    function onPointerDown(e) {
      const w = worldFromEvent(e);
      const hit = findCircleAt(w.x, w.y);
      if (!hit) return;
      hit.dragging = true;
      hit.pointerId = e.pointerId;
      hit.mesh.position.z = ++topZ;
      hit.lastT = performance.now();
      hit.velX = 0;
      hit.velY = 0;
      activeDrag = hit;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      canvas.classList.add('is-dragging');
      e.preventDefault();
    }

    function onPointerMove(e) {
      const w = worldFromEvent(e);
      if (activeDrag && activeDrag.pointerId === e.pointerId) {
        const nowT = performance.now();
        const dt = Math.max((nowT - activeDrag.lastT) / 1000, 0.001);
        const newOffX = w.x - activeDrag.ambX;
        const newOffY = w.y - activeDrag.ambY;
        activeDrag.velX = (newOffX - activeDrag.offsetX) / dt;
        activeDrag.velY = (newOffY - activeDrag.offsetY) / dt;
        activeDrag.offsetX = newOffX;
        activeDrag.offsetY = newOffY;
        activeDrag.lastT = nowT;
      } else {
        const hit = findCircleAt(w.x, w.y);
        states.forEach((s) => { s.hovered = false; });
        if (hit) hit.hovered = true;
        canvas.classList.toggle('is-hover', !!hit);
      }
    }

    function endDrag(e) {
      if (activeDrag && activeDrag.pointerId === e.pointerId) {
        activeDrag.dragging = false;
        const vmag = Math.hypot(activeDrag.velX, activeDrag.velY);
        if (vmag > MAX_RELEASE_SPEED) {
          const sc = MAX_RELEASE_SPEED / vmag;
          activeDrag.velX *= sc;
          activeDrag.velY *= sc;
        }
        try { canvas.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
        canvas.classList.remove('is-dragging');
        activeDrag = null;
      }
    }

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('pointerleave', (e) => {
      if (!activeDrag) canvas.classList.remove('is-hover');
    });

    // ---- Resize -----------------------------------------------------------
    function onResize() {
      applySize();
      states.forEach((s) => {
        s.radius = s.cfg.sizeFrac * minDim * 0.5;
      });
    }
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);

    // ---- Animation loop -----------------------------------------------------
    let rafId = null;
    let elapsed = 0;
    let lastTime = performance.now() / 1000;

    function tick(nowMs) {
      rafId = requestAnimationFrame(tick);
      const now = nowMs / 1000;
      let dt = now - lastTime;
      lastTime = now;
      dt = Math.min(dt, 0.05);
      elapsed += dt;

      states.forEach((s) => {
        const ambX = s.cfg.homeXFrac * width + Math.sin(elapsed * s.cfg.freq + s.cfg.phase) * s.cfg.ampXFrac * minDim * 2;
        const ambY = s.cfg.homeYFrac * height + Math.cos(elapsed * s.cfg.freq * 0.85 + s.cfg.phase) * s.cfg.ampYFrac * minDim * 2;
        s.ambX = ambX;
        s.ambY = ambY;

        if (!s.dragging) {
          const ax = -SPRING_K * s.offsetX - SPRING_C * s.velX;
          const ay = -SPRING_K * s.offsetY - SPRING_C * s.velY;
          s.velX += ax * dt;
          s.velY += ay * dt;
          s.offsetX += s.velX * dt;
          s.offsetY += s.velY * dt;
        }

        const px = ambX + s.offsetX;
        const py = ambY + s.offsetY;
        s.mesh.position.x = px;
        s.mesh.position.y = py;
        s.mesh.rotation.z = s.tiltRad + elapsed * s.cfg.rotSpeed;

        const targetScale = s.radius * ((s.hovered || s.dragging) ? 1.06 : 1);
        s.currentScale += (targetScale - s.currentScale) * Math.min(1, dt * 8);
        s.mesh.scale.set(s.currentScale, s.currentScale, 1);

        const hitSize = Math.max(s.radius * 2, 44);
        s.proxyEl.style.left = (px - hitSize / 2) + 'px';
        s.proxyEl.style.top = (height - py - hitSize / 2) + 'px';
        s.proxyEl.style.width = hitSize + 'px';
        s.proxyEl.style.height = hitSize + 'px';
      });

      renderer.render(scene, camera);
    }

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (rafId !== null) cancelAnimationFrame(rafId);
        rafId = null;
      } else if (rafId === null) {
        lastTime = performance.now() / 1000;
        rafId = requestAnimationFrame(tick);
      }
    });

    // Everything initialized without throwing — swap fallback for canvas.
    fallbackField.setAttribute('hidden', '');
    canvas.hidden = false;
    canvas.removeAttribute('aria-hidden');

    rafId = requestAnimationFrame(tick);

  } catch (err) {
    // If anything above failed, make sure the static fallback is showing
    // and the (possibly half-built) canvas stays out of the way.
    fallbackField.removeAttribute('hidden');
    canvas.hidden = true;
  }
})();