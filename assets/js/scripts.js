/* ============================================================
   KIM — CIRCLES
   Interactive motion controller for drifting, rotating circles
   with pointer parallax and keyboard controls.
   ============================================================ */

(function() {
  'use strict';

  const stage = document.getElementById('stage');
  const circleField = document.getElementById('circleField');
  const toggleMotionBtn = document.getElementById('toggleMotion');
  const toggleSoundBtn = document.getElementById('toggleSound');

  // Circle definitions with rotation speeds and drift paths
  const circleData = [
    { el: document.querySelector('.circle--a'), rotationSpeed: 0.8, driftIndex: 0 },
    { el: document.querySelector('.circle--b'), rotationSpeed: -0.65, driftIndex: 1 },
    { el: document.querySelector('.circle--c'), rotationSpeed: 0.75, driftIndex: 2 },
    { el: document.querySelector('.circle--d'), rotationSpeed: -0.9, driftIndex: 3 }
  ];

  let isMotionRunning = true;
  let isSoundEnabled = false;
  let audioContext = null;
  let oscillators = [];
  let gains = [];

  let mouseX = 0.5;
  let mouseY = 0.5;
  let parallaxStrength = 15;

  let animationId = null;
  let startTime = performance.now();

  // ---- Interaction: Toggle Motion ----
  toggleMotionBtn.addEventListener('click', () => {
    isMotionRunning = !isMotionRunning;
    toggleMotionBtn.setAttribute('aria-pressed', String(isMotionRunning));
  });

  // ---- Interaction: Toggle Sound (lazy init on gesture) ----
  toggleSoundBtn.addEventListener('click', () => {
    if (!isSoundEnabled) {
      initAudio();
      startAmbientDrone();
      isSoundEnabled = true;
    } else {
      stopAmbientDrone();
      isSoundEnabled = false;
    }
    toggleSoundBtn.setAttribute('aria-pressed', String(isSoundEnabled));
  });

  // ---- Keyboard: Space = pause, M = sound ----
  document.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && e.target === document.body) {
      e.preventDefault();
      isMotionRunning = !isMotionRunning;
      toggleMotionBtn.setAttribute('aria-pressed', String(isMotionRunning));
    }
    if (e.key?.toLowerCase() === 'm') {
      if (!isSoundEnabled) {
        initAudio();
        startAmbientDrone();
        isSoundEnabled = true;
      } else {
        stopAmbientDrone();
        isSoundEnabled = false;
      }
      toggleSoundBtn.setAttribute('aria-pressed', String(isSoundEnabled));
    }
  });

  // ---- Pointer Parallax ----
  document.addEventListener('mousemove', (e) => {
    mouseX = e.clientX / window.innerWidth;
    mouseY = e.clientY / window.innerHeight;
  });

  document.addEventListener('touchmove', (e) => {
    if (e.touches.length > 0) {
      mouseX = e.touches[0].clientX / window.innerWidth;
      mouseY = e.touches[0].clientY / window.innerHeight;
    }
  }, { passive: true });

  // ---- Audio: Ambient Drone ----
  function initAudio() {
    if (audioContext) return;
    audioContext = new (window.AudioContext || window.webkitAudioContext)();
  }

  function startAmbientDrone() {
    if (!audioContext) return;

    // Three drones at different frequencies to create a subtle harmonic bed
    const dronePitches = [110, 165, 220]; // A2, E3, A3
    const masterGain = audioContext.createGain();
    masterGain.gain.value = 0.08;
    masterGain.connect(audioContext.destination);

    dronePitches.forEach((freq) => {
      const osc = audioContext.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;

      const gain = audioContext.createGain();
      gain.gain.value = 0.3;
      gain.connect(masterGain);

      osc.connect(gain);
      osc.start();

      oscillators.push(osc);
      gains.push(gain);
    });
  }

  function stopAmbientDrone() {
    oscillators.forEach((osc) => {
      try {
        osc.stop();
      } catch (e) {
        // Already stopped or context closed
      }
    });
    oscillators = [];
    gains = [];
  }

  // ---- Pause on hidden, resume on return ----
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (isSoundEnabled) {
        stopAmbientDrone();
      }
      cancelAnimationFrame(animationId);
    } else {
      if (isSoundEnabled) {
        startAmbientDrone();
      }
      startAnimation();
    }
  });

  // ---- Animation Loop ----
  function startAnimation() {
    function update(now) {
      const elapsed = (now - startTime) / 1000;

      if (isMotionRunning) {
        circleData.forEach((data) => {
          const circle = data.el;
          if (!circle) return;

          // Rotation
          const rotation = elapsed * data.rotationSpeed * 60;

          // Drift path: each circle follows its own sine wave at different phases
          const phase = data.driftIndex * Math.PI / 2;
          const drift = Math.sin(elapsed * 0.5 + phase) * 8;

          // Parallax offset based on mouse position (normalized -1 to 1)
          const parallaxX = (mouseX - 0.5) * parallaxStrength;
          const parallaxY = (mouseY - 0.5) * parallaxStrength;

          circle.style.transform = `translate(${parallaxX}px, ${parallaxY}px) translate(var(--tx, 0), var(--ty, 0)) rotate(${rotation}deg)`;
        });
      }

      animationId = requestAnimationFrame(update);
    }

    animationId = requestAnimationFrame(update);
  }

  // ---- Start ----
  startAnimation();

  // ---- Cleanup on unload ----
  window.addEventListener('beforeunload', () => {
    if (isSoundEnabled) {
      stopAmbientDrone();
    }
    if (audioContext && audioContext.state !== 'closed') {
      audioContext.close();
    }
  });
})();