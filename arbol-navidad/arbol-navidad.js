/**
 * Arbol de Navidad 3D - Widget Transparente para HTML y PHP
 * Inspirado en Evergreen 3D (Three.js + Custom GLSL Shaders)
 *
 * Uso basico (1 linea en cualquier HTML o PHP):
 *   <script src="arbol-navidad/arbol-navidad.js"></script>
 *
 * Opciones via atributos data-* en el tag <script>:
 *   data-posicion="derecha"        // "derecha" | "izquierda"
 *   data-ancho="300"               // Ancho en px (alto se calcula 4:3 si no se pasa data-alto)
 *   data-alto="400"                // Alto en px (opcional)
 *   data-margen-x="10"             // Separacion horizontal del borde en px
 *   data-margen-y="0"              // Separacion inferior del borde en px
 *   data-nieve="true"              // Nieve cayendo alrededor del arbol ("true" | "false")
 *   data-suelo="false"             // Disco nevado debajo del arbol ("false" | "true")
 *   data-controles="false"         // Botones mini de Replay/Pausa/Cerrar ("false" | "true")
 *   data-interactivo="false"       // Permitir girar el arbol arrastrando ("false" | "true")
 *   data-solo-navidad="false"      // Mostrar solo del 1 de Dic al 6 de Ene ("false" | "true")
 *   data-ocultar-movil="false"     // Ocultar en pantallas < 640px ("false" | "true")
 *   data-zindex="999999"           // z-index del overlay
 */
(function () {
  'use strict';

  if (window.__ArbolNavidadCargado) return;
  window.__ArbolNavidadCargado = true;

  const THREE_CDNS = [
    'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js',
    'https://unpkg.com/three@0.160.0/build/three.module.min.js',
    'https://esm.sh/three@0.160.0'
  ];

  // Capturar el tag <script> actual para leer atributos data-*
  const currentScript =
    document.currentScript ||
    Array.from(document.querySelectorAll('script')).find(function (s) {
      return s.src && s.src.indexOf('arbol-navidad.js') !== -1;
    });

  function parseBool(val, fallback) {
    if (val === undefined || val === null || val === '') return fallback;
    if (typeof val === 'boolean') return val;
    const s = String(val).trim().toLowerCase();
    if (s === 'true' || s === '1' || s === 'si' || s === 'yes') return true;
    if (s === 'false' || s === '0' || s === 'no') return false;
    return fallback;
  }

  function parseNum(val, fallback) {
    if (val === undefined || val === null || val === '') return fallback;
    const n = Number(val);
    return Number.isFinite(n) ? n : fallback;
  }

  function readConfig() {
    const d = currentScript ? currentScript.dataset : {};
    const g = window.ArbolNavidadConfig || {};

    const ancho = parseNum(g.ancho !== undefined ? g.ancho : d.ancho, 300);
    const altoDefault = Math.round(ancho * 1.34);

    return {
      posicion: String(g.posicion || d.posicion || 'derecha').toLowerCase(),
      ancho: ancho,
      alto: parseNum(g.alto !== undefined ? g.alto : d.alto, altoDefault),
      margenX: parseNum(g.margenX !== undefined ? g.margenX : d.margenX, 8),
      margenY: parseNum(g.margenY !== undefined ? g.margenY : d.margenY, 0),
      nieve: parseBool(g.nieve !== undefined ? g.nieve : d.nieve, true),
      suelo: parseBool(g.suelo !== undefined ? g.suelo : d.suelo, false),
      controles: parseBool(g.controles !== undefined ? g.controles : d.controles, false),
      interactivo: parseBool(g.interactivo !== undefined ? g.interactivo : d.interactivo, false),
      soloNavidad: parseBool(g.soloNavidad !== undefined ? g.soloNavidad : d.soloNavidad, false),
      ocultarMovil: parseBool(g.ocultarMovil !== undefined ? g.ocultarMovil : d.ocultarMovil, false),
      zIndex: parseNum(g.zIndex !== undefined ? g.zIndex : d.zindex, 999999)
    };
  }

  function esTemporadaNavidena() {
    const now = new Date();
    const m = now.getMonth(); // 0 = Ene, 11 = Dic
    const day = now.getDate();
    return m === 11 || (m === 0 && day <= 6);
  }

  async function loadThree() {
    if (window.THREE && window.THREE.WebGLRenderer) {
      return window.THREE;
    }
    // Intentar primero copia local opcional junto a arbol-navidad.js si existe
    let lastErr = null;
    for (let i = 0; i < THREE_CDNS.length; i++) {
      try {
        const mod = await import(THREE_CDNS[i]);
        if (mod && mod.WebGLRenderer) return mod;
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || new Error('No se pudo cargar Three.js');
  }

  // PRNG determinista (LCG) para que el arbol siempre quede equilibrado
  function createRNG(seed) {
    let s = seed >>> 0;
    return function () {
      s = (Math.imul(1664525, s) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function clamp01(x) {
    return x < 0 ? 0 : x > 1 ? 1 : x;
  }

  function easeOutCubic(x) {
    const t = clamp01(x);
    return 1 - Math.pow(1 - t, 3);
  }

  function easeOutBack(x) {
    const t = clamp01(x);
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  }

  // Inversa exacta del avance de la chispa en espiral (velocidad lineal constante)
  // garlandProgress(time) = clamp01((8.7 - sqrt(max(0, 8.7^2 - 7.4*(time - 0.74)))) / 3.7)
  function garlandProgressAt(time) {
    if (time <= 0.74) return 0;
    const inside = 8.7 * 8.7 - 7.4 * (time - 0.74);
    if (inside <= 0) return 1;
    return clamp01((8.7 - Math.sqrt(inside)) / 3.7);
  }

  function birthTimeForProgress(p) {
    const u = clamp01(p);
    const term = 8.7 - 3.7 * u;
    return 0.74 + (8.7 * 8.7 - term * term) / 7.4;
  }

  // Perfil conico natural del abeto
  function radiusAt(u) {
    const t = clamp01(u);
    return 1.66 * Math.pow(1 - t, 0.87) * (1 + 0.06 * Math.sin(t * Math.PI)) + 0.045 * (1 - t);
  }

  const TREE_BOTTOM_Y = -2.08;
  const TREE_HEIGHT = 4.25;
  const SPIRAL_TURNS = 6.15;

  function garlandPoint(THREE, t, target) {
    const u = clamp01(t);
    const theta = u * SPIRAL_TURNS * Math.PI * 2;
    const y = TREE_BOTTOM_Y + 0.10 + u * (TREE_HEIGHT - 0.18);
    // Leve ondulacion organica apoyada sobre el borde exterior de las ramas
    const drape = Math.sin(theta * 3.0) * 0.025 * (1 - u * 0.55);
    const r = radiusAt(u) * 1.02 + 0.055;
    const out = target || new THREE.Vector3();
    out.set(Math.cos(theta) * r, y + drape, Math.sin(theta) * r);
    return out;
  }

  function createTreeApp(THREE, initialConfig) {
    let config = Object.assign({}, initialConfig);

    // Contenedor overlay flotante y transparente
    const host = document.createElement('div');
    host.id = 'arbol-navidad-widget';
    host.setAttribute('aria-hidden', 'true');

    const styleEl = document.createElement('style');
    styleEl.textContent = [
      '#arbol-navidad-widget {',
      '  position: fixed;',
      '  background: transparent !important;',
      '  border: none !important;',
      '  margin: 0 !important;',
      '  padding: 0 !important;',
      '  box-sizing: border-box;',
      '  user-select: none;',
      '  -webkit-user-select: none;',
      '  overflow: visible;',
      '}',
      '#arbol-navidad-widget canvas {',
      '  display: block;',
      '  width: 100% !important;',
      '  height: 100% !important;',
      '  background: transparent !important;',
      '  touch-action: none;',
      '}',
      '#arbol-navidad-widget.an-interactivo canvas {',
      '  cursor: grab;',
      '}',
      '#arbol-navidad-widget.an-interactivo canvas:active {',
      '  cursor: grabbing;',
      '}',
      '#arbol-navidad-widget .an-controls {',
      '  position: absolute;',
      '  bottom: 8px;',
      '  left: 50%;',
      '  transform: translateX(-50%);',
      '  display: flex;',
      '  gap: 6px;',
      '  pointer-events: auto;',
      '  opacity: 0.72;',
      '  transition: opacity 0.2s ease;',
      '}',
      '#arbol-navidad-widget .an-controls:hover {',
      '  opacity: 1;',
      '}',
      '#arbol-navidad-widget .an-btn {',
      '  border: 1px solid rgba(255, 228, 168, 0.45);',
      '  background: rgba(6, 30, 32, 0.78);',
      '  color: #ffe7b8;',
      '  border-radius: 999px;',
      '  height: 28px;',
      '  min-width: 28px;',
      '  padding: 0 10px;',
      '  font: 500 12px/1 system-ui, -apple-system, sans-serif;',
      '  display: inline-flex;',
      '  align-items: center;',
      '  justify-content: center;',
      '  gap: 5px;',
      '  cursor: pointer;',
      '  backdrop-filter: blur(4px);',
      '  -webkit-backdrop-filter: blur(4px);',
      '}',
      '#arbol-navidad-widget .an-btn:hover {',
      '  background: rgba(24, 72, 64, 0.92);',
      '}'
    ].join('\n');
    document.head.appendChild(styleEl);

    // Escena y camara
    const scene = new THREE.Scene();
    const tree = new THREE.Group();
    scene.add(tree);

    const camera = new THREE.PerspectiveCamera(35, config.ancho / config.alto, 0.1, 80);
    camera.position.set(0, 0.12, 10.65);
    camera.lookAt(0, 0.12, 0);

    const renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      premultipliedAlpha: true,
      powerPreference: 'high-performance'
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(renderer.domElement);

    // Luces para la estrella, el tronco y tapas doradas
    const hemiLight = new THREE.HemisphereLight(0xfff1d0, 0x0b2a22, 1.0);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff3d4, 2.2);
    keyLight.position.set(4.5, 6.5, 6.0);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xffc966, 1.25);
    rimLight.position.set(-5.0, 3.0, -4.0);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0x8fd6ff, 0.55);
    fillLight.position.set(-4.0, -1.0, 5.0);
    scene.add(fillLight);

    const rand = createRNG(20261225);

    // =========================================================================
    // 1. TRONCO
    // =========================================================================
    const trunkHeight = 4.25;
    const trunkGeo = new THREE.CylinderGeometry(0.025, 0.145, trunkHeight, 12, 1);
    trunkGeo.translate(0, trunkHeight * 0.5, 0); // pivote en la base
    const trunkMat = new THREE.MeshStandardMaterial({
      color: 0x4d2916,
      roughness: 0.92,
      metalness: 0.04
    });
    const trunkMesh = new THREE.Mesh(trunkGeo, trunkMat);
    trunkMesh.position.y = -2.42;
    trunkMesh.scale.set(1, 0.0001, 1);
    tree.add(trunkMesh);

    // =========================================================================
    // 2. AGUJAS Y RAMAS DEL PINO (LineSegments + Custom GLSL Shader)
    // =========================================================================
    const needlePositions = [];
    const needleOrigins = [];
    const needleColors = [];
    const needleBirths = [];
    const needleTips = [];

    const tmpColor = new THREE.Color();
    const tmpBase = new THREE.Vector3();
    const tmpTip = new THREE.Vector3();
    const tmpDir = new THREE.Vector3();
    const tmpSide = new THREE.Vector3();
    const tmpUp = new THREE.Vector3();
    const worldUp = new THREE.Vector3(0, 1, 0);

    function pushNeedle(origin, start, end, colorBase, colorTip, birth) {
      needlePositions.push(start.x, start.y, start.z, end.x, end.y, end.z);
      needleOrigins.push(origin.x, origin.y, origin.z, origin.x, origin.y, origin.z);
      needleColors.push(
        colorBase.r, colorBase.g, colorBase.b,
        colorTip.r, colorTip.g, colorTip.b
      );
      needleBirths.push(birth, birth);
      needleTips.push(0.0, 1.0);
    }

    const colBase = new THREE.Color();
    const colTip = new THREE.Color();

    function addTwigNeedles(origin, p0, p1, needleLen, density, birth, uHeight) {
      tmpDir.subVectors(p1, p0);
      const segLen = tmpDir.length();
      if (segLen < 0.001) return;
      tmpDir.divideScalar(segLen);

      // Base ortonormal alrededor de la ramita
      tmpSide.crossVectors(tmpDir, worldUp);
      if (tmpSide.lengthSq() < 0.0001) tmpSide.set(1, 0, 0);
      tmpSide.normalize();
      tmpUp.crossVectors(tmpSide, tmpDir).normalize();

      // Tallo oscuro de la ramita
      colBase.setRGB(0.07, 0.14, 0.08);
      colTip.setRGB(0.09, 0.22, 0.12);
      pushNeedle(origin, p0, p1, colBase, colTip, birth);

      const count = Math.max(4, Math.floor(segLen * density));
      for (let i = 0; i < count; i++) {
        const frac = (i + rand() * 0.8) / count;
        tmpBase.lerpVectors(p0, p1, frac);

        const radialDist = Math.hypot(tmpBase.x, tmpBase.z);
        const maxRHere = Math.max(0.15, radiusAt(uHeight));
        const ao = clamp01(0.28 + 0.72 * (radialDist / maxRHere));

        // Angulo alrededor de la ramita (mas denso hacia los costados y arriba)
        const phi = rand() * Math.PI * 2;
        const spread = 0.45 + rand() * 0.55;
        const forward = 0.42 + rand() * 0.48;
        const len = needleLen * (0.65 + 0.65 * rand()) * (1.0 - frac * 0.25);

        const cx = Math.cos(phi) * spread;
        const sy = Math.sin(phi) * spread * 0.82 + 0.15;

        tmpTip.set(
          tmpBase.x + (tmpDir.x * forward + tmpSide.x * cx + tmpUp.x * sy) * len,
          tmpBase.y + (tmpDir.y * forward + tmpSide.y * cx + tmpUp.y * sy) * len,
          tmpBase.z + (tmpDir.z * forward + tmpSide.z * cx + tmpUp.z * sy) * len
        );

        // Variacion rica de verdes de abeto
        const hue = 0.385 + (rand() - 0.5) * 0.045;
        const sat = 0.62 + rand() * 0.2;
        const lightBase = (0.055 + rand() * 0.04) * ao;
        const lightTip = (0.12 + rand() * 0.095) * (0.42 + 0.58 * ao);

        colBase.setHSL(hue, sat, lightBase);
        colTip.setHSL(hue - 0.01, sat * 0.95, lightTip);

        // Leve brillo dorado calido en la copa superior
        if (uHeight > 0.88) {
          const topWarm = smoothstepJS(0.88, 1.0, uHeight) * 0.45;
          tmpColor.setRGB(0.55, 0.42, 0.16);
          colTip.lerp(tmpColor, topWarm);
        }

        pushNeedle(origin, tmpBase, tmpTip, colBase, colTip, birth + frac * 0.14);
      }
    }

    function smoothstepJS(e0, e1, x) {
      const t = clamp01((x - e0) / (e1 - e0));
      return t * t * (3 - 2 * t);
    }

    // 23 capas verticales de ramas (whorls) + penacho superior
    const LAYERS = 23;
    const branchTipAnchors = []; // Para colgar las esferas en puntas reales de ramas

    for (let layer = 0; layer < LAYERS; layer++) {
      const u = layer / (LAYERS - 1) * 0.95;
      const yLayer = TREE_BOTTOM_Y + u * TREE_HEIGHT;
      const rLayer = radiusAt(u);
      const branchCount = Math.round(13 - u * 7.5 + (layer < 4 ? 2 : 0));
      const baseAngle = layer * 2.3999632; // Angulo aureo para evitar filas verticales
      const layerBirth = birthTimeForProgress(u);

      for (let b = 0; b < branchCount; b++) {
        const azimuth = baseAngle + (b / branchCount) * Math.PI * 2 + (rand() - 0.5) * 0.28;
        const bLen = rLayer * (0.86 + rand() * 0.24);
        const yStart = yLayer + (rand() - 0.5) * 0.08;
        const origin = new THREE.Vector3(0, yStart, 0);

        const dirX = Math.cos(azimuth);
        const dirZ = Math.sin(azimuth);
        const sideX = -dirZ;
        const sideZ = dirX;

        // Caida natural de la rama principal y leve curva ascendente en la punta
        const droop = (0.14 + 0.14 * (1 - u)) * (0.7 + rand() * 0.5);
        const mid = new THREE.Vector3(
          dirX * bLen * 0.55,
          yStart - droop * 0.65,
          dirZ * bLen * 0.55
        );
        const tip = new THREE.Vector3(
          dirX * bLen,
          yStart - droop + 0.055 * (1 - u * 0.5),
          dirZ * bLen
        );

        const bBirth = Math.max(0.75, layerBirth + (rand() - 0.5) * 0.22);
        const nLen = 0.115 + (1 - u) * 0.05;

        // Dos segmentos de la rama principal
        addTwigNeedles(origin, origin, mid, nLen, 44, bBirth, u);
        addTwigNeedles(origin, mid, tip, nLen * 0.92, 54, bBirth + 0.08, u);

        // Guardar puntas exteriores como posibles ganchos de esferas
        if (u >= 0.02 && u <= 0.88) {
          branchTipAnchors.push({
            pos: tip.clone(),
            u: u,
            azimuth: azimuth,
            birth: bBirth + 0.22
          });
        }

        // Ramitas laterales (izquierda y derecha) a lo largo de la rama principal
        const subPairs = Math.max(2, Math.round(3 + (1 - u) * 3.5));
        for (let s = 1; s <= subPairs; s++) {
          const sf = 0.22 + (s / (subPairs + 0.6)) * 0.66;
          const anchor = new THREE.Vector3().lerpVectors(origin, tip, sf);
          anchor.y -= Math.sin(sf * Math.PI) * droop * 0.35;

          const subLen = bLen * (0.44 - sf * 0.24) * (0.75 + rand() * 0.45);
          for (let sideSign = -1; sideSign <= 1; sideSign += 2) {
            const sAng = (0.58 + rand() * 0.35) * sideSign;
            const cA = Math.cos(sAng);
            const sA = Math.sin(sAng);
            const sx = dirX * cA + sideX * sA;
            const sz = dirZ * cA + sideZ * sA;
            const subTip = new THREE.Vector3(
              anchor.x + sx * subLen,
              anchor.y - 0.045 + rand() * 0.055,
              anchor.z + sz * subLen
            );
            addTwigNeedles(origin, anchor, subTip, nLen * 0.82, 46, bBirth + sf * 0.14, u);
          }
        }
      }
    }

    // Penacho frondoso en la punta superior justo debajo de la estrella
    const topOrigin = new THREE.Vector3(0, TREE_BOTTOM_Y + TREE_HEIGHT * 0.94, 0);
    const topBirth = birthTimeForProgress(0.97);
    for (let k = 0; k < 18; k++) {
      const ang = (k / 18) * Math.PI * 2 + rand() * 0.3;
      const upH = 0.16 + rand() * 0.26;
      const rad = 0.04 + rand() * 0.13;
      const topTip = new THREE.Vector3(
        Math.cos(ang) * rad,
        topOrigin.y + upH,
        Math.sin(ang) * rad
      );
      addTwigNeedles(topOrigin, topOrigin, topTip, 0.095, 58, topBirth, 0.97);
    }

    const needleGeo = new THREE.BufferGeometry();
    needleGeo.setAttribute('position', new THREE.Float32BufferAttribute(needlePositions, 3));
    needleGeo.setAttribute('aOrigin', new THREE.Float32BufferAttribute(needleOrigins, 3));
    needleGeo.setAttribute('color', new THREE.Float32BufferAttribute(needleColors, 3));
    needleGeo.setAttribute('birth', new THREE.Float32BufferAttribute(needleBirths, 1));
    needleGeo.setAttribute('aTip', new THREE.Float32BufferAttribute(needleTips, 1));

    const needleUniforms = {
      clock: { value: 0 },
      spark: { value: new THREE.Vector3(0, -10, 0) },
      sparkIntensity: { value: 0 },
      starGlow: { value: 0 }
    };

    const needleMat = new THREE.ShaderMaterial({
      uniforms: needleUniforms,
      transparent: false,
      depthWrite: true,
      depthTest: true,
      vertexShader: [
        'uniform float clock;',
        'uniform vec3 spark;',
        'uniform float sparkIntensity;',
        'uniform float starGlow;',
        'attribute vec3 aOrigin;',
        'attribute vec3 color;',
        'attribute float birth;',
        'attribute float aTip;',
        'varying vec3 vColor;',
        'varying float vAlpha;',
        'void main() {',
        '  float age = clock - birth;',
        '  if (age <= 0.0) {',
        '    vAlpha = 0.0;',
        '    vColor = color;',
        '    gl_Position = projectionMatrix * modelViewMatrix * vec4(aOrigin, 1.0);',
        '    return;',
        '  }',
        '  float unfold = smoothstep(0.0, 0.68, age);',
        '  float ease = 1.0 - pow(1.0 - unfold, 3.0);',
        '  float wobble = sin(age * 10.5) * exp(-age * 3.6) * 0.09 * smoothstep(0.0, 0.14, age);',
        '  vec3 rel = position - aOrigin;',
        '  // Despliegue radial con suave rebote elastico',
        '  vec3 grown = aOrigin + rel * (ease + wobble * 0.35);',
        '  grown.y -= (1.0 - ease) * 0.22 * length(rel.xz) + wobble * length(rel.xz) * 0.35;',
        '  // Brisa muy sutil en las puntas',
        '  float sway = sin(clock * 1.4 + position.y * 2.2 + position.x * 1.7) * 0.008 * aTip * ease;',
        '  grown.x += sway;',
        '',
        '  vec3 worldLike = grown;',
        '  // Iluminacion calida de la chispa en espiral',
        '  float dSpark = distance(worldLike, spark);',
        '  float sLight = exp(-dSpark * dSpark * 2.6) * sparkIntensity;',
        '',
        '  // Iluminacion dorada de la estrella sobre la copa superior',
        '  float dStar = distance(worldLike, vec3(0.0, 2.38, 0.0));',
        '  float topLight = exp(-dStar * dStar * 2.8) * starGlow * 0.85;',
        '',
        '  // Luz direccional sutil + calidez general de las luces navidenas',
        '  vec3 outDir = normalize(vec3(grown.x, 0.35, grown.z) + vec3(0.0001));',
        '  float key = max(0.0, dot(outDir, normalize(vec3(0.55, 0.72, 0.65))));',
        '  float warmRim = smoothstep(0.0, 1.5, length(grown.xz)) * 0.14;',
        '',
        '  vec3 col = color * (0.85 + 0.55 * key + 0.25 * aTip);',
        '  col += vec3(1.0, 0.74, 0.30) * (sLight * 0.85 + topLight + warmRim * 0.22 * ease);',
        '  vColor = col;',
        '  vAlpha = smoothstep(0.0, 0.12, age);',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(grown, 1.0);',
        '}'
      ].join('\n'),
      fragmentShader: [
        'varying vec3 vColor;',
        'varying float vAlpha;',
        'void main() {',
        '  if (vAlpha < 0.05) discard;',
        '  gl_FragColor = vec4(vColor, 1.0);',
        '}'
      ].join('\n')
    });

    const needlesMesh = new THREE.LineSegments(needleGeo, needleMat);
    tree.add(needlesMesh);

    // =========================================================================
    // 3. LUCES DE GUIRNALDA EN ESPIRAL (Points + Glow Shader)
    // =========================================================================
    const LIGHT_COUNT = 340;
    const lightPositions = new Float32Array(LIGHT_COUNT * 3);
    const lightColors = new Float32Array(LIGHT_COUNT * 3);
    const lightSizes = new Float32Array(LIGHT_COUNT);
    const lightBirths = new Float32Array(LIGHT_COUNT);
    const lightPhases = new Float32Array(LIGHT_COUNT);

    const gPt = new THREE.Vector3();
    for (let i = 0; i < LIGHT_COUNT; i++) {
      const t = 0.012 + (i / (LIGHT_COUNT - 1)) * 0.965;
      garlandPoint(THREE, t, gPt);
      const jitterR = (rand() - 0.5) * 0.06;
      const ang = Math.atan2(gPt.z, gPt.x);
      lightPositions[i * 3] = gPt.x + Math.cos(ang) * jitterR;
      lightPositions[i * 3 + 1] = gPt.y + (rand() - 0.5) * 0.045;
      lightPositions[i * 3 + 2] = gPt.z + Math.sin(ang) * jitterR;

      // 82% dorado calido/ambar, 18% acentos rojo/naranja calido
      const rPick = rand();
      if (rPick < 0.18) {
        tmpColor.setRGB(1.0, 0.28 + rand() * 0.14, 0.08);
        lightSizes[i] = 14.0 + rand() * 5.5;
      } else if (rPick < 0.58) {
        tmpColor.setRGB(1.0, 0.80 + rand() * 0.12, 0.34 + rand() * 0.14);
        lightSizes[i] = 15.0 + rand() * 6.5;
      } else {
        tmpColor.setRGB(1.0, 0.92 + rand() * 0.08, 0.62 + rand() * 0.18);
        lightSizes[i] = 13.0 + rand() * 5.5;
      }
      lightColors[i * 3] = tmpColor.r;
      lightColors[i * 3 + 1] = tmpColor.g;
      lightColors[i * 3 + 2] = tmpColor.b;

      lightBirths[i] = birthTimeForProgress(t);
      lightPhases[i] = rand() * Math.PI * 2;
    }

    const lightsGeo = new THREE.BufferGeometry();
    lightsGeo.setAttribute('position', new THREE.BufferAttribute(lightPositions, 3));
    lightsGeo.setAttribute('aColor', new THREE.BufferAttribute(lightColors, 3));
    lightsGeo.setAttribute('aSize', new THREE.BufferAttribute(lightSizes, 1));
    lightsGeo.setAttribute('aBirth', new THREE.BufferAttribute(lightBirths, 1));
    lightsGeo.setAttribute('aPhase', new THREE.BufferAttribute(lightPhases, 1));

    const lightsUniforms = {
      clock: { value: 0 },
      pixelRatio: { value: renderer.getPixelRatio() },
      sizeScale: { value: 1.0 }
    };

    const lightsMat = new THREE.ShaderMaterial({
      uniforms: lightsUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      vertexShader: [
        'uniform float clock;',
        'uniform float pixelRatio;',
        'uniform float sizeScale;',
        'attribute vec3 aColor;',
        'attribute float aSize;',
        'attribute float aBirth;',
        'attribute float aPhase;',
        'varying vec3 vColor;',
        'varying float vBright;',
        'void main() {',
        '  float age = clock - aBirth;',
        '  if (age <= 0.0) {',
        '    vBright = 0.0;',
        '    gl_PointSize = 0.0;',
        '    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);',
        '    return;',
        '  }',
        '  float fadeIn = smoothstep(0.0, 0.16, age);',
        '  float flash = exp(-age * 4.2) * 1.1;',
        '  float twinkle = 0.82 + 0.18 * sin(clock * (2.2 + mod(aPhase, 1.6)) + aPhase);',
        '  vBright = fadeIn * (twinkle + flash);',
        '  vColor = aColor;',
        '  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);',
        '  // Acercar levemente en Z para que las luces frontales nunca queden tapadas por puntas de agujas',
        '  mvPos.z += 0.24;',
        '  gl_PointSize = aSize * sizeScale * pixelRatio * (10.5 / max(1.0, -mvPos.z)) * (0.92 + flash * 0.38);',
        '  gl_Position = projectionMatrix * mvPos;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'varying vec3 vColor;',
        'varying float vBright;',
        'void main() {',
        '  if (vBright <= 0.01) discard;',
        '  vec2 uv = gl_PointCoord - 0.5;',
        '  float d = length(uv) * 2.0;',
        '  if (d > 1.0) discard;',
        '  float core = exp(-d * d * 18.0);',
        '  float halo = exp(-d * d * 4.4) * 0.54;',
        '  vec3 col = mix(vColor, vec3(1.0, 0.99, 0.92), core * 0.82);',
        '  float alpha = clamp((core * 1.15 + halo) * vBright, 0.0, 1.0);',
        '  gl_FragColor = vec4(col * (1.0 + core * 0.3), alpha);',
        '}'
      ].join('\n')
    });

    const lightsPoints = new THREE.Points(lightsGeo, lightsMat);
    lightsPoints.renderOrder = 10;
    tree.add(lightsPoints);

    // =========================================================================
    // 4. CHISPA COMETA PRINCIPAL + ESTELA DE CHISPAS DORADAS
    // =========================================================================
    const TRAIL_COUNT = 78;
    const trailPositions = new Float32Array(TRAIL_COUNT * 3);
    const trailSizes = new Float32Array(TRAIL_COUNT);
    const trailAlphas = new Float32Array(TRAIL_COUNT);
    const trailOffsets = [];

    for (let i = 0; i < TRAIL_COUNT; i++) {
      trailOffsets.push({
        lag: i === 0 ? 0 : (i / TRAIL_COUNT) * 0.095,
        rx: (rand() - 0.5) * 0.14,
        ry: (rand() - 0.35) * 0.16,
        rz: (rand() - 0.5) * 0.14,
        phase: rand() * Math.PI * 2,
        baseSize: i === 0 ? 52.0 : 10.0 + (1 - i / TRAIL_COUNT) * 18.0
      });
    }

    const trailGeo = new THREE.BufferGeometry();
    const trailPosAttr = new THREE.BufferAttribute(trailPositions, 3);
    const trailSizeAttr = new THREE.BufferAttribute(trailSizes, 1);
    const trailAlphaAttr = new THREE.BufferAttribute(trailAlphas, 1);
    trailGeo.setAttribute('position', trailPosAttr);
    trailGeo.setAttribute('aSize', trailSizeAttr);
    trailGeo.setAttribute('aAlpha', trailAlphaAttr);

    const trailUniforms = {
      pixelRatio: { value: renderer.getPixelRatio() },
      sizeScale: { value: 1.0 }
    };

    const trailMat = new THREE.ShaderMaterial({
      uniforms: trailUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      vertexShader: [
        'uniform float pixelRatio;',
        'uniform float sizeScale;',
        'attribute float aSize;',
        'attribute float aAlpha;',
        'varying float vAlpha;',
        'void main() {',
        '  vAlpha = aAlpha;',
        '  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);',
        '  mvPos.z += 0.26;',
        '  gl_PointSize = aSize * sizeScale * pixelRatio * (10.5 / max(1.0, -mvPos.z));',
        '  gl_Position = projectionMatrix * mvPos;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'varying float vAlpha;',
        'void main() {',
        '  if (vAlpha <= 0.01) discard;',
        '  float d = length(gl_PointCoord - 0.5) * 2.0;',
        '  if (d > 1.0) discard;',
        '  float core = exp(-d * d * 12.0);',
        '  float halo = exp(-d * d * 2.8) * 0.65;',
        '  vec3 col = mix(vec3(1.0, 0.72, 0.22), vec3(1.0, 0.99, 0.92), core);',
        '  float alpha = clamp((core + halo) * vAlpha, 0.0, 1.0);',
        '  gl_FragColor = vec4(col, alpha);',
        '}'
      ].join('\n')
    });

    const trailPoints = new THREE.Points(trailGeo, trailMat);
    trailPoints.renderOrder = 11;
    tree.add(trailPoints);

    // =========================================================================
    // 5. ESFERAS DE VIDRIO CON CAPUCHON DORADO Y BALANCEO AMORTIGUADO
    // =========================================================================
    function createGlassMaterial(hexColor, isPearl) {
      return new THREE.ShaderMaterial({
        uniforms: {
          uBaseColor: { value: new THREE.Color(hexColor) },
          uIsPearl: { value: isPearl ? 1.0 : 0.0 }
        },
        vertexShader: [
          'varying vec3 vNormalView;',
          'varying vec3 vViewPos;',
          'varying vec3 vNormalWorld;',
          'void main() {',
          '  vNormalView = normalize(normalMatrix * normal);',
          '  vNormalWorld = normalize(mat3(modelMatrix) * normal);',
          '  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);',
          '  vViewPos = -mvPos.xyz;',
          '  gl_Position = projectionMatrix * mvPos;',
          '}'
        ].join('\n'),
        fragmentShader: [
          'uniform vec3 uBaseColor;',
          'uniform float uIsPearl;',
          'varying vec3 vNormalView;',
          'varying vec3 vViewPos;',
          'varying vec3 vNormalWorld;',
          'void main() {',
          '  vec3 N = normalize(vNormalView);',
          '  vec3 V = normalize(vViewPos);',
          '  vec3 L1 = normalize(vec3(0.55, 0.72, 0.85));',
          '  vec3 L2 = normalize(vec3(-0.75, 0.25, 0.45));',
          '  vec3 H1 = normalize(L1 + V);',
          '  vec3 H2 = normalize(L2 + V);',
          '',
          '  float diff1 = max(dot(N, L1), 0.0);',
          '  float diff2 = max(dot(N, L2), 0.0);',
          '  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.8);',
          '',
          '  // Reflejo especular principal tipo ventana brillante',
          '  float specMain = pow(max(dot(N, H1), 0.0), 48.0);',
          '  float specWindow = smoothstep(0.86, 0.95, dot(N, H1)) * 0.9;',
          '  float specSoft = pow(max(dot(N, H2), 0.0), 16.0) * 0.25;',
          '',
          '  // Gradiente de profundidad realista de esfera de vidrio',
          '  vec3 deepTint = uBaseColor * mix(0.24, 0.48, uIsPearl);',
          '  vec3 litColor = mix(deepTint, uBaseColor * 1.12, 0.28 + 0.72 * diff1);',
          '  litColor += uBaseColor * diff2 * 0.25;',
          '',
          '  // Reflejo calido inferior de las luces del arbol',
          '  float warmBounce = smoothstep(0.1, -0.8, N.y) * 0.24;',
          '  litColor += vec3(1.0, 0.72, 0.30) * warmBounce * (1.0 - uIsPearl * 0.45);',
          '',
          '  // Borde Fresnel luminoso + brillos especulares',
          '  vec3 rimColor = mix(vec3(1.0, 0.88, 0.65), vec3(1.0, 0.99, 0.96), uIsPearl);',
          '  litColor += rimColor * fresnel * mix(0.65, 0.38, uIsPearl);',
          '  litColor += vec3(1.0, 0.98, 0.93) * (specMain * 0.95 + specWindow + specSoft);',
          '',
          '  gl_FragColor = vec4(litColor, 1.0);',
          '}'
        ].join('\n')
      });
    }

    const baubleMaterials = [
      createGlassMaterial(0xc81624, false), // Rojo rubi intenso
      createGlassMaterial(0xb80f1d, false), // Carmesi profundo
      createGlassMaterial(0xf2e9d6, true),  // Marfil perlado
      createGlassMaterial(0xe3a020, false)  // Dorado metalico
    ];

    const capMat = new THREE.MeshStandardMaterial({
      color: 0xf4c855,
      metalness: 0.85,
      roughness: 0.22
    });

    const sphereGeo = new THREE.SphereGeometry(1, 22, 18);
    const capGeo = new THREE.CylinderGeometry(0.26, 0.31, 0.24, 10);
    const ringGeo = new THREE.TorusGeometry(0.15, 0.045, 6, 12);

    // Seleccionar ~56 posiciones bien espaciadas en las puntas de las ramas
    const baubles = [];
    const shuffledAnchors = branchTipAnchors.slice();
    for (let i = shuffledAnchors.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = shuffledAnchors[i];
      shuffledAnchors[i] = shuffledAnchors[j];
      shuffledAnchors[j] = tmp;
    }

    const TARGET_BAUBLES = 58;
    const minDist = 0.43;

    for (let i = 0; i < shuffledAnchors.length && baubles.length < TARGET_BAUBLES; i++) {
      const cand = shuffledAnchors[i];
      let tooClose = false;
      for (let k = 0; k < baubles.length; k++) {
        if (cand.pos.distanceTo(baubles[k].pivot.position) < minDist) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;

      const r = (0.088 + rand() * 0.03) * (1.0 - cand.u * 0.28);
      const pivot = new THREE.Group();
      pivot.position.copy(cand.pos);
      // Empujar levemente hacia afuera para que cuelgue limpia al borde de las agujas
      const outLen = Math.hypot(pivot.position.x, pivot.position.z);
      if (outLen > 0.01) {
        pivot.position.x += (pivot.position.x / outLen) * 0.045;
        pivot.position.z += (pivot.position.z / outLen) * 0.045;
      }

      // Distribucion de colores: ~56% rojo, ~28% marfil perlado, ~16% dorado
      const cRoll = rand();
      const matIdx = cRoll < 0.34 ? 0 : cRoll < 0.56 ? 1 : cRoll < 0.84 ? 2 : 3;

      const ball = new THREE.Mesh(sphereGeo, baubleMaterials[matIdx]);
      ball.scale.setScalar(r);
      ball.position.y = -r * 1.15;
      pivot.add(ball);

      const cap = new THREE.Mesh(capGeo, capMat);
      cap.scale.setScalar(r);
      cap.position.y = -r * 0.16;
      pivot.add(cap);

      const ring = new THREE.Mesh(ringGeo, capMat);
      ring.scale.setScalar(r);
      ring.position.y = -r * 0.02;
      pivot.add(ring);

      pivot.scale.setScalar(0.0001);
      pivot.visible = false;
      tree.add(pivot);

      baubles.push({
        pivot: pivot,
        birth: cand.birth,
        phase: rand() * Math.PI * 2,
        swingAmp: 0.34 + rand() * 0.24,
        swingDir: rand() > 0.5 ? 1 : -1
      });
    }

    // =========================================================================
    // 6. ESTRELLA 3D FACETADA DORADA + HALO CALIDO
    // =========================================================================
    function createFacetedStarGeometry(outerR, innerR, depth) {
      const verts = [];
      const points = 5;
      const ring = [];
      for (let i = 0; i < points * 2; i++) {
        const angle = (i * Math.PI) / points + Math.PI / 2;
        const rad = i % 2 === 0 ? outerR : innerR;
        ring.push(new THREE.Vector3(Math.cos(angle) * rad, Math.sin(angle) * rad, 0));
      }
      const frontApex = new THREE.Vector3(0, 0, depth);
      const backApex = new THREE.Vector3(0, 0, -depth);

      for (let i = 0; i < ring.length; i++) {
        const a = ring[i];
        const b = ring[(i + 1) % ring.length];
        // Cara delantera
        verts.push(frontApex.x, frontApex.y, frontApex.z, a.x, a.y, a.z, b.x, b.y, b.z);
        // Cara trasera (orden invertido para normal hacia atras)
        verts.push(backApex.x, backApex.y, backApex.z, b.x, b.y, b.z, a.x, a.y, a.z);
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      geo.computeVertexNormals();
      return geo;
    }

    const starGroup = new THREE.Group();
    starGroup.position.set(0, TREE_BOTTOM_Y + TREE_HEIGHT + 0.34, 0);
    starGroup.scale.setScalar(0.0001);
    starGroup.visible = false;
    tree.add(starGroup);

    const starGeo = createFacetedStarGeometry(0.45, 0.19, 0.155);
    const starMat = new THREE.MeshStandardMaterial({
      color: 0xffd54f,
      emissive: 0xd48210,
      emissiveIntensity: 0.44,
      metalness: 0.58,
      roughness: 0.24,
      flatShading: true
    });
    const starMesh = new THREE.Mesh(starGeo, starMat);
    starGroup.add(starMesh);

    // Halo calido suave detras de la estrella
    const starGlowGeo = new THREE.BufferGeometry();
    starGlowGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3));
    const starGlowUniforms = {
      uAlpha: { value: 0 },
      pixelRatio: { value: renderer.getPixelRatio() },
      sizeScale: { value: 1.0 }
    };
    const starGlowMat = new THREE.ShaderMaterial({
      uniforms: starGlowUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      vertexShader: [
        'uniform float pixelRatio;',
        'uniform float sizeScale;',
        'void main() {',
        '  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);',
        '  mvPos.z -= 0.18;',
        '  gl_PointSize = 118.0 * sizeScale * pixelRatio * (10.5 / max(1.0, -mvPos.z));',
        '  gl_Position = projectionMatrix * mvPos;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform float uAlpha;',
        'void main() {',
        '  if (uAlpha <= 0.01) discard;',
        '  float d = length(gl_PointCoord - 0.5) * 2.0;',
        '  if (d > 1.0) discard;',
        '  float g = exp(-d * d * 4.2) * 0.55;',
        '  gl_FragColor = vec4(1.0, 0.84, 0.36, g * uAlpha);',
        '}'
      ].join('\n')
    });
    const starGlowPoints = new THREE.Points(starGlowGeo, starGlowMat);
    starGlowPoints.renderOrder = 12;
    starGroup.add(starGlowPoints);

    // =========================================================================
    // 7. SUELO NEVADO OPCIONAL (apagado por defecto para no manchar fondos claros)
    // =========================================================================
    const groundGeo = new THREE.PlaneGeometry(5.6, 5.6);
    groundGeo.rotateX(-Math.PI / 2);
    const groundUniforms = {
      clock: { value: 0 },
      uLightPower: { value: 0 }
    };
    const groundMat = new THREE.ShaderMaterial({
      uniforms: groundUniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: [
        'varying vec2 vUv;',
        'void main() {',
        '  vUv = uv;',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform float clock;',
        'uniform float uLightPower;',
        'varying vec2 vUv;',
        'float hash(vec2 p) {',
        '  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);',
        '}',
        'void main() {',
        '  vec2 p = (vUv - 0.5) * 2.0;',
        '  float r = length(p);',
        '  if (r > 1.0) discard;',
        '  float fade = pow(1.0 - smoothstep(0.15, 1.0, r), 1.6);',
        '  float shadow = smoothstep(0.0, 0.58, r);',
        '  float grain = hash(floor(vUv * 240.0));',
        '  float sparkle = step(0.992, hash(floor(vUv * 120.0) + floor(clock * 2.0) * 0.01)) * (1.0 - r);',
        '  vec3 snowCol = mix(vec3(0.06, 0.14, 0.17), vec3(0.42, 0.58, 0.65), shadow);',
        '  // Reflejo dorado de las luces sobre la nieve',
        '  float warmPool = exp(-pow(r - 0.36, 2.0) * 14.0) * uLightPower;',
        '  snowCol += vec3(1.0, 0.80, 0.42) * warmPool * 0.52;',
        '  snowCol += vec3(1.0, 0.96, 0.85) * sparkle * 0.85;',
        '  snowCol *= (0.93 + 0.07 * grain);',
        '  gl_FragColor = vec4(snowCol, fade * 0.72);',
        '}'
      ].join('\n')
    });
    const groundMesh = new THREE.Mesh(groundGeo, groundMat);
    groundMesh.position.y = -2.42;
    groundMesh.renderOrder = 1;
    groundMesh.visible = config.suelo;
    scene.add(groundMesh);

    // =========================================================================
    // 8. NIEVE CAYENDO CON DESVANECIMIENTO SUAVE EN BORDES
    // =========================================================================
    const SNOW_COUNT = 260;
    const snowPositions = new Float32Array(SNOW_COUNT * 3);
    const snowSizes = new Float32Array(SNOW_COUNT);
    const snowAlphas = new Float32Array(SNOW_COUNT);
    const flakes = [];

    for (let i = 0; i < SNOW_COUNT; i++) {
      const f = {
        x: (rand() - 0.5) * 4.2,
        y: -2.4 + rand() * 5.6,
        z: (rand() - 0.5) * 4.0,
        vy: 0.24 + rand() * 0.38,
        swayAmp: 0.08 + rand() * 0.18,
        swayFreq: 0.5 + rand() * 1.1,
        phase: rand() * Math.PI * 2,
        size: 3.5 + rand() * 6.5,
        alpha: 0.45 + rand() * 0.45
      };
      flakes.push(f);
      snowPositions[i * 3] = f.x;
      snowPositions[i * 3 + 1] = f.y;
      snowPositions[i * 3 + 2] = f.z;
      snowSizes[i] = f.size;
      snowAlphas[i] = f.alpha;
    }

    const snowGeo = new THREE.BufferGeometry();
    const snowPosAttr = new THREE.BufferAttribute(snowPositions, 3);
    snowGeo.setAttribute('position', snowPosAttr);
    snowGeo.setAttribute('aSize', new THREE.BufferAttribute(snowSizes, 1));
    snowGeo.setAttribute('aAlpha', new THREE.BufferAttribute(snowAlphas, 1));

    const snowUniforms = {
      pixelRatio: { value: renderer.getPixelRatio() },
      sizeScale: { value: 1.0 }
    };

    const snowMat = new THREE.ShaderMaterial({
      uniforms: snowUniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: [
        'uniform float pixelRatio;',
        'uniform float sizeScale;',
        'attribute float aSize;',
        'attribute float aAlpha;',
        'varying float vAlpha;',
        'void main() {',
        '  // Desvanecer copos cerca de los bordes para evitar corte rectangular',
        '  float edgeX = 1.0 - smoothstep(1.55, 2.15, abs(position.x));',
        '  float edgeTop = 1.0 - smoothstep(2.45, 3.05, position.y);',
        '  float edgeBot = smoothstep(-2.45, -1.85, position.y);',
        '  vAlpha = aAlpha * edgeX * edgeTop * edgeBot;',
        '  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);',
        '  gl_PointSize = aSize * sizeScale * pixelRatio * (9.5 / max(1.0, -mvPos.z));',
        '  gl_Position = projectionMatrix * mvPos;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'varying float vAlpha;',
        'void main() {',
        '  if (vAlpha <= 0.01) discard;',
        '  float d = length(gl_PointCoord - 0.5) * 2.0;',
        '  if (d > 1.0) discard;',
        '  float soft = smoothstep(1.0, 0.15, d);',
        '  gl_FragColor = vec4(0.95, 0.98, 1.0, soft * vAlpha);',
        '}'
      ].join('\n')
    });

    const snowPoints = new THREE.Points(snowGeo, snowMat);
    snowPoints.visible = config.nieve;
    scene.add(snowPoints);

    // =========================================================================
    // CONTROLES OPCIONALES (Replay / Pausa / Ocultar)
    // =========================================================================
    const controlsBar = document.createElement('div');
    controlsBar.className = 'an-controls';

    const btnReplay = document.createElement('button');
    btnReplay.type = 'button';
    btnReplay.className = 'an-btn';
    btnReplay.title = 'Repetir animacion';
    btnReplay.innerHTML =
      '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M3 10a9 9 0 1 1 2 8M3 3v7h7"></path></svg><span>Replay</span>';

    const btnPause = document.createElement('button');
    btnPause.type = 'button';
    btnPause.className = 'an-btn';
    btnPause.title = 'Pausar / Reanudar';
    btnPause.textContent = '❚❚';

    const btnClose = document.createElement('button');
    btnClose.type = 'button';
    btnClose.className = 'an-btn';
    btnClose.title = 'Ocultar arbol';
    btnClose.textContent = '✕';

    controlsBar.appendChild(btnReplay);
    controlsBar.appendChild(btnPause);
    controlsBar.appendChild(btnClose);
    host.appendChild(controlsBar);

    // =========================================================================
    // ESTADO DE ANIMACION E INTERACCION
    // =========================================================================
    let time = 0;
    let angle = 0;
    let paused = false;
    let destroyed = false;
    let rafId = null;
    let lastNow = performance.now();

    let dragging = false;
    let dragLastX = 0;

    function onPointerDown(e) {
      if (!config.interactivo) return;
      dragging = true;
      dragLastX = e.clientX;
      if (renderer.domElement.setPointerCapture) {
        try { renderer.domElement.setPointerCapture(e.pointerId); } catch (_) {}
      }
    }

    function onPointerMove(e) {
      if (!dragging) return;
      const dx = e.clientX - dragLastX;
      dragLastX = e.clientX;
      angle += dx * 0.01;
    }

    function onPointerUp() {
      dragging = false;
    }

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    function replay() {
      time = 0;
      angle = 0;
      paused = false;
      btnPause.textContent = '❚❚';
      trunkMesh.scale.set(1, 0.0001, 1);
      starGroup.visible = false;
      starGroup.scale.setScalar(0.0001);
      for (let i = 0; i < baubles.length; i++) {
        baubles[i].pivot.visible = false;
        baubles[i].pivot.scale.setScalar(0.0001);
      }
    }

    function togglePause() {
      paused = !paused;
      btnPause.textContent = paused ? '▶' : '❚❚';
    }

    btnReplay.addEventListener('click', replay);
    btnPause.addEventListener('click', togglePause);
    btnClose.addEventListener('click', function () {
      host.style.display = 'none';
    });

    // =========================================================================
    // LAYOUT RESPONSIVE Y APLICACION DE CONFIGURACION
    // =========================================================================
    function applyLayout() {
      const vw = window.innerWidth || 1024;
      const isMobile = vw < 640;

      if (config.ocultarMovil && isMobile) {
        host.style.display = 'none';
        return;
      }

      if (host.dataset.manualHidden !== '1') {
        host.style.display = 'block';
      }

      // En pantallas chicas escalar automaticamente para no tapar la web
      const scaleFactor = isMobile ? Math.min(1, (vw * 0.44) / config.ancho) : 1;
      const w = Math.max(120, Math.round(config.ancho * scaleFactor));
      const h = Math.max(160, Math.round(config.alto * scaleFactor));

      host.style.width = w + 'px';
      host.style.height = h + 'px';
      host.style.bottom = config.margenY + 'px';
      host.style.zIndex = String(config.zIndex);

      if (config.posicion === 'izquierda' || config.posicion === 'left') {
        host.style.left = config.margenX + 'px';
        host.style.right = 'auto';
      } else {
        host.style.right = config.margenX + 'px';
        host.style.left = 'auto';
      }

      host.style.pointerEvents = config.interactivo ? 'auto' : 'none';
      host.classList.toggle('an-interactivo', !!config.interactivo);

      controlsBar.style.display = config.controles ? 'flex' : 'none';
      snowPoints.visible = !!config.nieve;
      groundMesh.visible = !!config.suelo;

      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);

      // Ajustar tamano de particulas proporcionalmente al alto del widget
      const sScale = Math.max(0.45, h / 460);
      lightsUniforms.sizeScale.value = sScale;
      trailUniforms.sizeScale.value = sScale;
      starGlowUniforms.sizeScale.value = sScale;
      snowUniforms.sizeScale.value = sScale;
    }

    window.addEventListener('resize', applyLayout);

    // =========================================================================
    // LOOP DE ANIMACION
    // =========================================================================
    const sparkPos = new THREE.Vector3();
    const tmpTrailPt = new THREE.Vector3();

    function animate(now) {
      if (destroyed) return;
      rafId = requestAnimationFrame(animate);

      const dt = Math.min(0.08, Math.max(0, (now - lastNow) / 1000));
      lastNow = now;

      if (!paused) {
        time += dt;
        if (!dragging) {
          const rotSpeed = 0.10 + 0.06 * easeOutCubic((time - 7.0) / 3.0);
          angle += dt * rotSpeed;
        }
      }

      tree.rotation.y = angle;

      // 1. Crecimiento del tronco (0.0s -> 0.8s)
      const trunkGrow = easeOutCubic(time / 0.82);
      trunkMesh.scale.set(1, Math.max(0.0001, trunkGrow), 1);

      // 2. Chispa cometa subiendo en espiral (0.74s -> 7.6s)
      const prog = garlandProgressAt(time);
      const sparkActive = time > 0.72 && prog < 0.998;
      const sparkFadeOut = prog >= 0.998 ? clamp01(1 - (time - 7.6) * 2.2) : 1.0;

      garlandPoint(THREE, prog, sparkPos);
      needleUniforms.clock.value = time;
      needleUniforms.spark.value.copy(sparkPos);
      needleUniforms.sparkIntensity.value =
        time > 0.72 ? (sparkActive ? 1.0 : sparkFadeOut) : 0.0;

      lightsUniforms.clock.value = time;

      // Actualizar particulas de la estela de la chispa
      const showTrail = time > 0.72 && sparkFadeOut > 0.01;
      for (let i = 0; i < TRAIL_COUNT; i++) {
        const o = trailOffsets[i];
        const tLag = prog - o.lag;
        if (!showTrail || tLag <= 0.0) {
          trailAlphas[i] = 0;
          trailSizes[i] = 0;
        } else {
          garlandPoint(THREE, tLag, tmpTrailPt);
          const spread = i === 0 ? 0 : (i / TRAIL_COUNT);
          const drift = Math.sin(time * 6.0 + o.phase) * 0.03 * spread;
          trailPositions[i * 3] = tmpTrailPt.x + o.rx * spread + drift;
          trailPositions[i * 3 + 1] = tmpTrailPt.y + o.ry * spread + spread * 0.08;
          trailPositions[i * 3 + 2] = tmpTrailPt.z + o.rz * spread;
          trailSizes[i] = o.baseSize * (i === 0 ? (0.92 + 0.14 * Math.sin(time * 24.0)) : 1.0);
          trailAlphas[i] = (i === 0 ? 1.0 : (1.0 - spread) * 0.88) * sparkFadeOut;
        }
      }
      trailPosAttr.needsUpdate = true;
      trailSizeAttr.needsUpdate = true;
      trailAlphaAttr.needsUpdate = true;

      // 3. Aparicion y balanceo armonico amortiguado de las esferas
      for (let i = 0; i < baubles.length; i++) {
        const b = baubles[i];
        const age = time - b.birth;
        if (age <= 0) {
          b.pivot.visible = false;
        } else {
          b.pivot.visible = true;
          const pop = easeOutBack(age / 0.42);
          b.pivot.scale.setScalar(Math.max(0.0001, pop));
          const damped = Math.sin(age * 6.2 + b.phase) * Math.exp(-age * 1.45) * b.swingAmp;
          const idleSway = Math.sin(time * 1.35 + b.phase) * 0.025;
          b.pivot.rotation.z = (damped + idleSway) * b.swingDir;
          b.pivot.rotation.x = damped * 0.35;
        }
      }

      // 4. Estrella superior (aparece al llegar la chispa a la cima ~7.58s)
      const starAge = time - 7.55;
      if (starAge > 0) {
        starGroup.visible = true;
        const sPop = easeOutBack(starAge / 0.55);
        starGroup.scale.setScalar(Math.max(0.0001, sPop));
        const shimmer = 0.88 + 0.12 * Math.sin(time * 3.2);
        starGlowUniforms.uAlpha.value = clamp01(starAge / 0.4) * shimmer;
        needleUniforms.starGlow.value = clamp01(starAge / 0.5) * shimmer;
        starMat.emissiveIntensity = 0.40 + 0.14 * Math.sin(time * 2.8);
      } else {
        starGroup.visible = false;
        starGlowUniforms.uAlpha.value = 0;
        needleUniforms.starGlow.value = 0;
      }

      // 5. Suelo nevado opcional
      if (groundMesh.visible) {
        groundUniforms.clock.value = time;
        groundUniforms.uLightPower.value = clamp01((time - 0.8) / 3.5);
      }

      // 6. Nieve cayendo
      if (snowPoints.visible && !paused) {
        for (let i = 0; i < SNOW_COUNT; i++) {
          const f = flakes[i];
          f.y -= f.vy * dt;
          if (f.y < -2.45) {
            f.y = 3.05;
            f.x = (rand() - 0.5) * 4.2;
          }
          const xNow = f.x + Math.sin(time * f.swayFreq + f.phase) * f.swayAmp;
          snowPositions[i * 3] = xNow;
          snowPositions[i * 3 + 1] = f.y;
          snowPositions[i * 3 + 2] = f.z;
        }
        snowPosAttr.needsUpdate = true;
      }

      renderer.render(scene, camera);
    }

    document.body.appendChild(host);
    applyLayout();
    rafId = requestAnimationFrame(animate);

    // API publica para controlar desde la pagina si se desea
    return {
      replay: replay,
      pause: function () {
        paused = true;
        btnPause.textContent = '▶';
      },
      play: function () {
        paused = false;
        btnPause.textContent = '❚❚';
      },
      togglePause: togglePause,
      show: function () {
        host.dataset.manualHidden = '0';
        host.style.display = 'block';
        applyLayout();
      },
      hide: function () {
        host.dataset.manualHidden = '1';
        host.style.display = 'none';
      },
      configure: function (newOpts) {
        config = Object.assign({}, config, newOpts || {});
        if (newOpts && newOpts.ancho !== undefined && newOpts.alto === undefined) {
          config.alto = Math.round(config.ancho * 1.34);
        }
        applyLayout();
      },
      getConfig: function () {
        return Object.assign({}, config);
      },
      destroy: function () {
        destroyed = true;
        if (rafId) cancelAnimationFrame(rafId);
        window.removeEventListener('resize', applyLayout);
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        renderer.dispose();
        if (host.parentNode) host.parentNode.removeChild(host);
        if (styleEl.parentNode) styleEl.parentNode.removeChild(styleEl);
        window.__ArbolNavidadCargado = false;
      }
    };
  }

  function init() {
    const cfg = readConfig();
    if (cfg.soloNavidad && !esTemporadaNavidena()) {
      return;
    }

    loadThree()
      .then(function (THREE) {
        window.ArbolNavidad = createTreeApp(THREE, cfg);
      })
      .catch(function (err) {
        console.warn('[ArbolNavidad] No se pudo inicializar el arbol 3D:', err);
      });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
