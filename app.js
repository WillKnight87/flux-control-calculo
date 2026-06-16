/**
 * Flux Control — Prototipo interactivo de derivadas visuales
 * Curva paramétrica de flujo de energía + reactor acoplado a la pendiente (derivada)
 */

(function () {
  'use strict';

  // ── DOM ──
  const reactorCanvas = document.getElementById('reactorCanvas');
  const curveCanvas = document.getElementById('curveCanvas');
  const reactorCtx = reactorCanvas.getContext('2d');
  const curveCtx = curveCanvas.getContext('2d');
  const tangentSlider = document.getElementById('tangentSlider');
  const expansionGauge = document.getElementById('expansionGauge');
  const expansionValue = document.getElementById('expansionValue');
  const stabilityArc = document.getElementById('stabilityArc');
  const stabilityPercent = document.getElementById('stabilityPercent');
  const feedbackCard = document.getElementById('feedbackCard');
  const feedbackIcon = document.getElementById('feedbackIcon');
  const feedbackText = document.getElementById('feedbackText');
  const statusDot = document.getElementById('statusDot');
  const headerStatus = document.getElementById('headerStatus');
  const slopeDisplay = document.getElementById('slopeDisplay');
  const directionDisplay = document.getElementById('directionDisplay');
  const intensityDisplay = document.getElementById('intensityDisplay');
  const sliderPositionLabel = document.getElementById('sliderPositionLabel');

  const RING_CIRCUMFERENCE = 264;

  // ── Curva paramétrica: flujo de energía ──
  // x(t) = t,  y(t) = A·sin(ωt) + B·(t-0.5)²  →  forma ondulada con tendencia
  const CURVE = {
    tMin: 0,
    tMax: 1,
    amplitude: 0.35,
    frequency: 3.2,
    trend: 0.4,
  };

  function curvePoint(t) {
    const x = t;
    const y =
      CURVE.amplitude * Math.sin(CURVE.frequency * Math.PI * 2 * t) +
      CURVE.trend * Math.pow(t - 0.5, 2) -
      0.08;
    return { x, y };
  }

  function curveDerivative(t) {
    const dx = 1;
    const dy =
      CURVE.amplitude * CURVE.frequency * Math.PI * 2 * Math.cos(CURVE.frequency * Math.PI * 2 * t) +
      2 * CURVE.trend * (t - 0.5);
    return { dx, dy };
  }

  function slopeAt(t) {
    const d = curveDerivative(t);
    return d.dy / d.dx;
  }

  // ── Estado global ──
  let tParam = 0.5;
  let currentSlope = 0;
  let reactorPhase = 0;
  let particles = [];
  let lastTime = 0;

  // ── Resize ──
  function resizeCanvases() {
    [reactorCanvas, curveCanvas].forEach((canvas) => {
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      const ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    });
  }

  // ── Utilidades de mapeo curva → canvas ──
  function getCurveTransform(w, h) {
    const padX = 48;
    const padY = 36;
    const plotW = w - padX * 2;
    const plotH = h - padY * 2;
    return {
      padX,
      padY,
      plotW,
      plotH,
      toScreen(pt) {
        return {
          sx: padX + pt.x * plotW,
          sy: padY + plotH * (1 - (pt.y + 0.15) / 0.85),
        };
      },
      toMath(sx, sy) {
        return {
          x: (sx - padX) / plotW,
          y: (1 - (sy - padY) / plotH) * 0.85 - 0.15,
        };
      },
    };
  }

  // ── Dibujar panel de curva ──
  function drawCurvePanel() {
    const w = curveCanvas.clientWidth;
    const h = curveCanvas.clientHeight;
    const tf = getCurveTransform(w, h);
    const ctx = curveCtx;

    ctx.clearRect(0, 0, w, h);

    // Fondo grid sutil
    ctx.strokeStyle = 'rgba(255, 107, 43, 0.06)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 10; i++) {
      const x = tf.padX + (tf.plotW / 10) * i;
      ctx.beginPath();
      ctx.moveTo(x, tf.padY);
      ctx.lineTo(x, tf.padY + tf.plotH);
      ctx.stroke();
    }
    for (let i = 0; i <= 6; i++) {
      const y = tf.padY + (tf.plotH / 6) * i;
      ctx.beginPath();
      ctx.moveTo(tf.padX, y);
      ctx.lineTo(tf.padX + tf.plotW, y);
      ctx.stroke();
    }

    // Ejes
    ctx.strokeStyle = 'rgba(255, 140, 66, 0.25)';
    ctx.lineWidth = 1.5;
    const zeroY = tf.toScreen({ x: 0, y: 0 }).sy;
    ctx.beginPath();
    ctx.moveTo(tf.padX, zeroY);
    ctx.lineTo(tf.padX + tf.plotW, zeroY);
    ctx.stroke();

    // Curva principal
    const steps = 200;
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const t = CURVE.tMin + (i / steps) * (CURVE.tMax - CURVE.tMin);
      const pt = curvePoint(t);
      const { sx, sy } = tf.toScreen(pt);
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    const grad = ctx.createLinearGradient(tf.padX, 0, tf.padX + tf.plotW, 0);
    grad.addColorStop(0, '#ff6b2b');
    grad.addColorStop(0.5, '#ffb347');
    grad.addColorStop(1, '#ff8c42');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 3;
    ctx.shadowColor = 'rgba(255, 107, 43, 0.5)';
    ctx.shadowBlur = 12;
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Glow bajo la curva
    ctx.lineTo(tf.padX + tf.plotW, tf.padY + tf.plotH);
    ctx.lineTo(tf.padX, tf.padY + tf.plotH);
    ctx.closePath();
    const fillGrad = ctx.createLinearGradient(0, tf.padY, 0, tf.padY + tf.plotH);
    fillGrad.addColorStop(0, 'rgba(255, 107, 43, 0.12)');
    fillGrad.addColorStop(1, 'rgba(255, 107, 43, 0)');
    ctx.fillStyle = fillGrad;
    ctx.fill();

    // Punto actual + tangente
    const pt = curvePoint(tParam);
    const { sx, sy } = tf.toScreen(pt);
    const slope = slopeAt(tParam);
    currentSlope = slope;

    const tangentLen = Math.min(tf.plotW * 0.22, 90);
    const angle = Math.atan(slope * (tf.plotH / tf.plotW) / 0.85);
    const dx = Math.cos(angle) * tangentLen;
    const dy = -Math.sin(angle) * tangentLen;

    // Línea tangente
    ctx.beginPath();
    ctx.moveTo(sx - dx, sy - dy);
    ctx.lineTo(sx + dx, sy + dy);
    ctx.strokeStyle = '#00d4aa';
    ctx.lineWidth = 2.5;
    ctx.shadowColor = 'rgba(0, 212, 170, 0.6)';
    ctx.shadowBlur = 10;
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Triángulo de pendiente (rise/run visual)
    const runLen = 40;
    const riseLen = -slope * (runLen * tf.plotH / tf.plotW) / 0.85;
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = 'rgba(0, 212, 170, 0.4)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + runLen, sy);
    ctx.lineTo(sx + runLen, sy + riseLen);
    ctx.lineTo(sx, sy);
    ctx.stroke();
    ctx.setLineDash([]);

    // Punto de contacto
    ctx.beginPath();
    ctx.arc(sx, sy, 8, 0, Math.PI * 2);
    ctx.fillStyle = '#ff8c42';
    ctx.shadowColor = 'rgba(255, 140, 66, 0.8)';
    ctx.shadowBlur = 16;
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.beginPath();
    ctx.arc(sx, sy, 14, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 140, 66, 0.4)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Etiquetas intuitivas
    ctx.font = '600 11px Rajdhani, sans-serif';
    ctx.fillStyle = 'rgba(255, 180, 100, 0.7)';
    ctx.fillText('Trayectoria del flujo', tf.padX, tf.padY - 12);
    ctx.fillStyle = 'rgba(0, 212, 170, 0.8)';
    ctx.fillText('Línea tangente · pendiente = cambio instantáneo', sx + 16, sy - 16);
  }

  // ── Partículas del reactor ──
  function initParticles(count, cx, cy, radius) {
    particles = [];
    for (let i = 0; i < count; i++) {
      particles.push({
        angle: Math.random() * Math.PI * 2,
        dist: radius * (0.4 + Math.random() * 0.6),
        speed: 0.008 + Math.random() * 0.015,
        size: 1 + Math.random() * 2,
        alpha: 0.3 + Math.random() * 0.5,
      });
    }
  }

  // ── Dibujar reactor ──
  function drawReactor(dt) {
    const w = reactorCanvas.clientWidth;
    const h = reactorCanvas.clientHeight;
    const ctx = reactorCtx;
    const cx = w / 2;
    const cy = h * 0.42;

    ctx.clearRect(0, 0, w, h);

    // Anillos exteriores
    const instability = Math.min(1, Math.abs(currentSlope) * 2.5);
    const baseRadius = Math.min(w, h) * 0.18;
    const pulse = 1 + Math.sin(reactorPhase * 3) * 0.04 * instability;
    const expansionFactor = 1 + currentSlope * 0.35;
    const coreRadius = baseRadius * pulse * Math.max(0.5, Math.min(1.8, expansionFactor));

    if (particles.length === 0) initParticles(60, cx, cy, baseRadius * 1.5);

    reactorPhase += dt * (0.001 + instability * 0.004);

    // Fondo radial
    const bgGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, baseRadius * 2.5);
    bgGrad.addColorStop(0, `rgba(255, 107, 43, ${0.08 + instability * 0.06})`);
    bgGrad.addColorStop(1, 'rgba(10, 10, 15, 0)');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Anillos orbitales
    for (let r = 1; r <= 3; r++) {
      const ringR = baseRadius * (1.2 + r * 0.35) + Math.sin(reactorPhase + r) * 4 * instability;
      ctx.beginPath();
      ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255, 107, 43, ${0.12 - r * 0.03})`;
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Partículas
    particles.forEach((p) => {
      p.angle += p.speed * (1 + instability * 2) * (currentSlope >= 0 ? 1 : -1);
      const wobble = Math.sin(reactorPhase * 2 + p.angle * 3) * instability * 8;
      const px = cx + Math.cos(p.angle) * (p.dist + wobble);
      const py = cy + Math.sin(p.angle) * (p.dist + wobble);
      ctx.beginPath();
      ctx.arc(px, py, p.size, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, ${140 + instability * 80}, ${66 - instability * 40}, ${p.alpha})`;
      ctx.fill();
    });

    // Núcleo exterior glow
    const outerGlow = ctx.createRadialGradient(cx, cy, coreRadius * 0.5, cx, cy, coreRadius * 2);
    outerGlow.addColorStop(0, `rgba(255, 107, 43, ${0.5 + instability * 0.3})`);
    outerGlow.addColorStop(0.5, `rgba(255, 60, 20, ${0.15 + instability * 0.2})`);
    outerGlow.addColorStop(1, 'rgba(255, 107, 43, 0)');
    ctx.fillStyle = outerGlow;
    ctx.beginPath();
    ctx.arc(cx, cy, coreRadius * 2, 0, Math.PI * 2);
    ctx.fill();

    // Núcleo principal
    const coreGrad = ctx.createRadialGradient(
      cx - coreRadius * 0.2,
      cy - coreRadius * 0.2,
      0,
      cx,
      cy,
      coreRadius
    );
    const hueShift = instability * 30;
    coreGrad.addColorStop(0, '#fff5e6');
    coreGrad.addColorStop(0.3, `rgb(255, ${180 - hueShift}, ${80 - hueShift})`);
    coreGrad.addColorStop(0.7, '#ff6b2b');
    coreGrad.addColorStop(1, '#8b2500');

    ctx.beginPath();
    ctx.arc(cx, cy, coreRadius, 0, Math.PI * 2);
    ctx.fillStyle = coreGrad;
    ctx.shadowColor = instability > 0.6 ? '#ff3355' : '#ff6b2b';
    ctx.shadowBlur = 20 + instability * 30;
    ctx.fill();
    ctx.shadowBlur = 0;

    // Parpadeo de inestabilidad
    if (instability > 0.55) {
      const flicker = Math.random() > 0.7 ? 0.15 : 0;
      ctx.beginPath();
      ctx.arc(cx, cy, coreRadius * 1.05, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255, 51, 85, ${flicker})`;
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    // Etiqueta central
    ctx.font = '600 10px Orbitron, sans-serif';
    ctx.fillStyle = 'rgba(255, 200, 150, 0.5)';
    ctx.textAlign = 'center';
    ctx.fillText('NÚCLEO FLUX', cx, cy + coreRadius + 28);
    ctx.textAlign = 'left';
  }

  // ── Actualizar UI de feedback ──
  function updateFeedbackUI() {
    const slope = currentSlope;
    const absSlope = Math.abs(slope);
    const stability = Math.max(0, Math.min(100, Math.round((1 - absSlope * 1.8) * 100)));

    // Gauge de expansión (-1 a 1 mapeado visualmente)
    const clampedSlope = Math.max(-1, Math.min(1, slope));
    const gaugePct = Math.abs(clampedSlope) * 50;
    expansionGauge.style.width = `${gaugePct}%`;
    expansionGauge.classList.toggle('negative', clampedSlope < 0);
    if (clampedSlope >= 0) {
      expansionGauge.style.transform = 'translateX(0)';
    }
    expansionValue.textContent = clampedSlope >= 0
      ? `+${(clampedSlope * 100).toFixed(0)}%`
      : `${(clampedSlope * 100).toFixed(0)}%`;

    // Anillo de estabilidad
    const offset = RING_CIRCUMFERENCE * (1 - stability / 100);
    stabilityArc.style.strokeDashoffset = offset;
    stabilityPercent.textContent = `${stability}%`;

    if (stability > 70) {
      stabilityArc.style.stroke = '#44dd99';
      stabilityArc.style.filter = 'drop-shadow(0 0 4px #44dd99)';
    } else if (stability > 40) {
      stabilityArc.style.stroke = '#ffb347';
      stabilityArc.style.filter = 'drop-shadow(0 0 4px #ffb347)';
    } else {
      stabilityArc.style.stroke = '#ff3355';
      stabilityArc.style.filter = 'drop-shadow(0 0 4px #ff3355)';
    }

    // Métricas del panel derecho
    slopeDisplay.textContent = absSlope < 0.02 ? 'Plana' : slope.toFixed(2);
    directionDisplay.textContent =
      absSlope < 0.02 ? 'Equilibrio' : slope > 0 ? '↑ Subiendo' : '↓ Bajando';
    intensityDisplay.textContent =
      absSlope < 0.15 ? 'Baja' : absSlope < 0.45 ? 'Media' : 'Alta';

    // Posición del slider
    const pct = (tParam - CURVE.tMin) / (CURVE.tMax - CURVE.tMin);
    if (pct < 0.2) sliderPositionLabel.textContent = 'Inicio';
    else if (pct > 0.8) sliderPositionLabel.textContent = 'Final';
    else if (pct > 0.45 && pct < 0.55) sliderPositionLabel.textContent = 'Centro';
    else sliderPositionLabel.textContent = `${Math.round(pct * 100)}%`;

    // Feedback textual
    feedbackCard.classList.remove('critical', 'stable');
    statusDot.classList.remove('unstable');

    if (absSlope < 0.08) {
      feedbackCard.classList.add('stable');
      feedbackIcon.textContent = '◎';
      feedbackText.textContent =
        'El núcleo está en equilibrio. Aquí la curva apenas cambia: la tasa de expansión es casi cero. Este es un punto de reposo del flujo.';
      headerStatus.textContent = 'Reactor estable';
    } else if (slope > 0.35) {
      feedbackCard.classList.add('critical');
      feedbackIcon.textContent = '▲';
      statusDot.classList.add('unstable');
      feedbackText.textContent =
        '¡Expansión acelerada! La tangente apunta hacia arriba: el flujo crece rápido en este instante. El núcleo absorbe energía y crece.';
      headerStatus.textContent = 'Sobrecarga detectada';
    } else if (slope < -0.35) {
      feedbackCard.classList.add('critical');
      feedbackIcon.textContent = '▼';
      statusDot.classList.add('unstable');
      feedbackText.textContent =
        'Contracción intensa. La tangente cae: el flujo disminuye aquí. El núcleo se comprime y libera presión hacia afuera.';
      headerStatus.textContent = 'Presión crítica';
    } else if (slope > 0) {
      feedbackIcon.textContent = '↗';
      feedbackText.textContent =
        'Crecimiento moderado. La pendiente positiva indica que el flujo gana energía poco a poco — como inflar un globo lentamente.';
      headerStatus.textContent = 'Expansión controlada';
    } else {
      feedbackIcon.textContent = '↘';
      feedbackText.textContent =
        'Decaimiento suave. La pendiente negativa muestra que el flujo pierde intensidad en este tramo del recorrido.';
      headerStatus.textContent = 'Contracción activa';
    }
  }

  // ── Slider ──
  function onSliderChange() {
    const val = parseInt(tangentSlider.value, 10);
    tParam = CURVE.tMin + (val / 1000) * (CURVE.tMax - CURVE.tMin);
    updateFeedbackUI();
  }

  tangentSlider.addEventListener('input', onSliderChange);

  // ── Loop de renderizado ──
  function loop(timestamp) {
    const dt = timestamp - lastTime;
    lastTime = timestamp;

    drawCurvePanel();
    drawReactor(dt);
    requestAnimationFrame(loop);
  }

  // ── Init ──
  window.addEventListener('resize', resizeCanvases);
  resizeCanvases();
  onSliderChange();
  requestAnimationFrame(loop);
})();
