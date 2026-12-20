// Globo 3D do estúdio. O estado é função do tempo da rolagem: cada notícia ocupa 2 unidades,
// a primeira de viagem e a segunda de leitura.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.169.0/build/three.module.js';

const RAD = Math.PI / 180;
const AZUL = 0x2f7bff;
const VERMELHO = 0xe5262b;

const vetor = (lat, lon, r = 1) => {
  const phi = (lon + 180) * RAD;
  const theta = (90 - lat) * RAD;
  return new THREE.Vector3(-Math.cos(phi) * Math.sin(theta), Math.cos(theta), Math.sin(phi) * Math.sin(theta)).multiplyScalar(r);
};

// ponto entre duas direções pelo círculo máximo
const entre = (a, b, t) => {
  const q = new THREE.Quaternion().setFromUnitVectors(a, b);
  return a.clone().applyQuaternion(new THREE.Quaternion().slerp(q, t));
};
const suave = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const limitar = (v) => Math.min(1, Math.max(0, v));

export async function criarGlobo(canvas, materias) {
  // no celular: menos pixels, texturas menores e 30 quadros por segundo, para não travar
  const leve = matchMedia('(max-width: 760px), (pointer: coarse)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !leve, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, leve ? 1.25 : 2));
  const cena = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.05, 100);

  const mapa = await new THREE.TextureLoader().loadAsync(leve ? 'assets/mapa-m.jpg' : 'assets/mapa.jpg');
  mapa.anisotropy = Math.min(leve ? 4 : 16, renderer.capabilities.getMaxAnisotropy());

  // Terra com o dia e a noite do horário real
  const sol = new THREE.Vector3();
  cena.add(new THREE.Mesh(
    new THREE.SphereGeometry(1, leve ? 64 : 96, leve ? 48 : 64),
    new THREE.ShaderMaterial({
      uniforms: { mapa: { value: mapa }, sol: { value: sol } },
      vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vVista;
        void main() {
          vUv = uv; vN = normalize(mat3(modelMatrix) * normal);
          vec4 mundo = modelMatrix * vec4(position, 1.0);
          vVista = normalize(cameraPosition - mundo.xyz);
          gl_Position = projectionMatrix * viewMatrix * mundo;
        }`,
      fragmentShader: `uniform sampler2D mapa; uniform vec3 sol; varying vec2 vUv; varying vec3 vN; varying vec3 vVista;
        void main() {
          vec3 cor = texture2D(mapa, vUv).rgb;
          float dia = smoothstep(-0.2, 0.3, dot(vN, sol));
          vec3 noite = cor * vec3(0.66, 0.8, 1.15) + vec3(0.0, 0.015, 0.04);
          vec3 final = mix(noite, cor * 1.3, dia);
          float borda = pow(1.0 - max(dot(vN, vVista), 0.0), 2.5);
          gl_FragColor = vec4(final + vec3(0.18, 0.48, 1.0) * borda * 0.9, 1.0);
        }`,
    }),
  ));

  // grade de meridianos e paralelos
  const linhas = [];
  for (let lat = -75; lat <= 75; lat += 15) for (let lon = -180; lon < 180; lon += 3) linhas.push(vetor(lat, lon, 1.002), vetor(lat, lon + 3, 1.002));
  for (let lon = -180; lon < 180; lon += 15) for (let lat = -84; lat < 84; lat += 3) linhas.push(vetor(lat, lon, 1.002), vetor(lat + 3, lon, 1.002));
  cena.add(new THREE.LineSegments(
    new THREE.BufferGeometry().setFromPoints(linhas),
    new THREE.LineBasicMaterial({ color: 0x9cc4ff, transparent: true, opacity: 0.16, depthWrite: false }),
  ));

  // atmosfera
  cena.add(new THREE.Mesh(
    new THREE.SphereGeometry(1.14, 64, 48),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `varying vec3 vN; varying vec3 vVista;
        void main() {
          vec4 mundo = modelMatrix * vec4(position, 1.0);
          vN = normalize(mat3(modelMatrix) * normal); vVista = normalize(cameraPosition - mundo.xyz);
          gl_Position = projectionMatrix * viewMatrix * mundo;
        }`,
      fragmentShader: `varying vec3 vN; varying vec3 vVista;
        void main() {
          float f = pow(clamp(-dot(vN, vVista) * 2.1, 0.0, 1.0), 2.2);
          gl_FragColor = vec4(0.18, 0.48, 1.0, 1.0) * f * 0.75;
        }`,
    }),
  ));

  // país em destaque, pintado numa tela 2D e colado sobre a Terra
  const tinta = document.createElement('canvas');
  tinta.width = leve ? 2048 : 4096;
  tinta.height = tinta.width / 2;
  const ctx = tinta.getContext('2d');
  const texturaPais = new THREE.CanvasTexture(tinta);
  texturaPais.colorSpace = THREE.SRGBColorSpace;
  texturaPais.anisotropy = mapa.anisotropy;
  const matPais = new THREE.MeshBasicMaterial({ map: texturaPais, transparent: true, depthWrite: false });
  cena.add(new THREE.Mesh(new THREE.SphereGeometry(1.0015, leve ? 64 : 96, leve ? 48 : 64), matPais));
  // "br:120,ar:80" diz quantos caracteres do contorno pertencem a cada país
  const paisesDe = (li) => {
    let inicio = 0;
    return (li.dataset.bandeiras || '').split(',').filter(Boolean).map((parte) => {
      const [iso, tamanho] = parte.split(':');
      const d = li.dataset.d.slice(inicio, (inicio += +tamanho));
      return { iso, d };
    });
  };
  const bandeiras = new Map();
  await Promise.all([...new Set(materias.flatMap((li) => paisesDe(li).map((p) => p.iso)))].filter(Boolean).map((iso) =>
    new Promise((pronto) => {
      const img = new Image();
      img.onload = () => pronto(bandeiras.set(iso, img));
      img.onerror = pronto; // sem bandeira, o país fica vermelho
      img.src = `assets/flags/${iso}.svg`;
    })));

  // retângulo em graus de cada pedaço (continente, ilha) do país
  const caixas = (d) => d.split('M').filter(Boolean).map((anel) => {
    const n = anel.match(/-?[\d.]+/g).map(Number);
    const xs = n.filter((_, i) => i % 2 === 0), ys = n.filter((_, i) => i % 2);
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  }).sort((a, b) => (b.x1 - b.x0) * (b.y1 - b.y0) - (a.x1 - a.x0) * (a.y1 - a.y0));

  // a bandeira cobre o território principal; o que ficar fora dele ganha a sua própria
  const desenharBandeira = (img, { x0, x1, y0, y1 }) => {
    const achatamento = Math.max(0.2, Math.cos((90 - (y0 + y1) / 2) * RAD));
    const s = Math.max(((x1 - x0) * achatamento) / 4, (y1 - y0) / 3);
    const w = (4 * s) / achatamento, h = 3 * s;
    ctx.drawImage(img, (x0 + x1 - w) / 2, (y0 + y1 - h) / 2, w, h);
  };

  const pintar = (li) => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, tinta.width, tinta.height);
    ctx.setTransform(tinta.width / 360, 0, 0, tinta.height / 180, 0, 0);
    for (const { iso, d } of paisesDe(li)) {
      const contorno = new Path2D(d);
      const img = bandeiras.get(iso);
      ctx.save();
      ctx.clip(contorno);
      ctx.fillStyle = '#e5262b';
      ctx.fill(contorno);
      if (img) {
        const [principal, ...resto] = caixas(d);
        desenharBandeira(img, principal);
        for (const c of resto) {
          const fora = c.x0 > principal.x1 || c.x1 < principal.x0 || c.y0 > principal.y1 || c.y1 < principal.y0;
          if (fora) desenharBandeira(img, c);
        }
      }
      ctx.restore();
      ctx.lineJoin = 'round';
      ctx.lineWidth = 0.24;
      ctx.strokeStyle = '#fff';
      ctx.stroke(contorno);
    }
    texturaPais.needsUpdate = true;
  };

  // marcador: ponto, anel pulsando e feixe de luz
  const pontos = materias.map((li) => vetor(+li.dataset.lat, +li.dataset.lon));
  const marcador = new THREE.Group();
  const ponto = new THREE.Mesh(new THREE.SphereGeometry(0.011, 16, 16), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const anel = new THREE.Mesh(new THREE.RingGeometry(0.034, 0.041, 64), new THREE.MeshBasicMaterial({ color: VERMELHO, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
  const feixe = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0022, 0.0045, 0.22, 12, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.11),
    new THREE.MeshBasicMaterial({ color: VERMELHO, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  const anel2 = new THREE.Mesh(anel.geometry, anel.material.clone());
  marcador.add(ponto, anel, anel2, feixe);
  cena.add(marcador);

  // rota de uma notícia à seguinte
  const inicio = vetor(5, -35);
  const rotas = pontos.map((b, i) => {
    const a = i ? pontos[i - 1] : inicio;
    const altura = 0.04 + a.angleTo(b) * 0.09;
    const curva = new THREE.CatmullRomCurve3(Array.from({ length: 48 }, (_, k) => {
      const t = k / 47;
      return entre(a, b, t).multiplyScalar(1.004 + Math.sin(Math.PI * t) * altura);
    }));
    const tubo = new THREE.Mesh(
      new THREE.TubeGeometry(curva, 120, 0.0018, 6),
      new THREE.MeshBasicMaterial({ color: 0x8fbcff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    tubo.visible = false;
    cena.add(tubo);
    return tubo;
  });

  // os dois anéis da logo, visíveis só com o globo afastado
  const aneis = [[VERMELHO, 1.28, 1.25, 0.35], [AZUL, 1.36, 1.9, -0.5]].map(([cor, r, x, y]) => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.004, 8, 200), new THREE.MeshBasicMaterial({ color: cor, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.rotation.set(x, y, 0);
    cena.add(m);
    return m;
  });

  const estrelas = new Float32Array(1800 * 3);
  for (let i = 0; i < estrelas.length; i += 3) new THREE.Vector3().randomDirection().multiplyScalar(20 + Math.random() * 20).toArray(estrelas, i);
  cena.add(new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(estrelas, 3)),
    new THREE.PointsMaterial({ color: 0xcfe0ff, size: 0.09, transparent: true, opacity: 0.8 }),
  ));

  let W = 1, H = 1, ox = 0, oy = 0, tempo = 0, pintado = -1, visivel = false, quadro = 0;

  const medir = () => {
    W = canvas.clientWidth || 1;
    H = canvas.clientHeight || 1;
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    // no computador o globo fica à direita da tarja; no celular, acima dela
    ox = W > 760 ? -0.18 * W : 0;
    oy = W > 760 ? -0.01 * H : 0.09 * H;
  };

  const posicionarSol = () => {
    const agora = new Date();
    const hora = agora.getUTCHours() + agora.getUTCMinutes() / 60;
    const dia = (agora - Date.UTC(agora.getUTCFullYear(), 0, 1)) / 864e5;
    sol.copy(vetor(-23.44 * Math.cos((2 * Math.PI * (dia + 10)) / 365), (12 - hora) * 15));
  };

  const desenhar = (ms) => {
    const n = materias.length;
    const g = Math.max(0, tempo); // antes de zero é a abertura, com a logo virando globo
    const i = Math.min(n - 1, Math.floor(g / 2));
    const local = g - i * 2;
    const viagem = suave(limitar(local / 1.1));
    const chegada = limitar((local - 0.8) / 0.4);
    const saida = i < n - 1 ? limitar((local - 1.75) / 0.25) : 0;

    const tamanhoNaTela = W > 760 ? Math.min(0.46 * H, 0.29 * W) : 0.56 * W;
    const perto = Math.hypot(H / 2 / Math.tan(17.5 * RAD) / tamanhoNaTela, 1);
    let direcao = entre(i ? pontos[i - 1] : inicio, pontos[i], viagem);
    if (tempo < 0) {
      const giro = suave(limitar((tempo + 1.3) / 1.3));
      direcao = vetor(5, -35 - 240 * (1 - giro));
    }
    // distância em que o globo ocupa o mesmo espaço da logo
    const raio = Math.min(W, H) * 0.3;
    const abertura = Math.hypot(H / 2 / Math.tan(17.5 * RAD) / raio, 1);
    const distancia = i === 0
      ? THREE.MathUtils.lerp(abertura, perto, viagem)
      : perto + Math.sin(Math.PI * viagem) * Math.min(1.1, 0.2 + 0.6 * pontos[i - 1].angleTo(pontos[i]));
    camera.position.copy(direcao).multiplyScalar(distancia);
    camera.lookAt(0, 0, 0);
    const lado = i === 0 ? viagem : 1;
    camera.setViewOffset(W, H, ox * lado, oy * lado, W, H);
    camera.updateProjectionMatrix();

    // pinta só ao chegar: rolando depressa, as notícias do caminho não são repintadas
    if (pintado !== i && chegada > 0) {
      pintado = i;
      pintar(materias[i]);
    }
    matPais.opacity = 0.93 * chegada * (1 - saida);

    marcador.position.copy(pontos[i]).multiplyScalar(1.004);
    marcador.lookAt(pontos[i].clone().multiplyScalar(2));
    marcador.visible = chegada > 0;
    const pulso = (ms / 1600) % 1;
    anel.scale.setScalar(chegada * (0.8 + pulso * 2.2));
    anel.material.opacity = (1 - pulso) * (1 - saida);
    const pulso2 = (pulso + 0.5) % 1;
    anel2.scale.setScalar(chegada * (0.8 + pulso2 * 2.2));
    anel2.material.opacity = (1 - pulso2) * (1 - saida);
    ponto.scale.setScalar(chegada * 1.3);
    feixe.scale.z = chegada * (1 - saida);

    rotas.forEach((tubo, k) => {
      tubo.visible = k === i && local < 1.2;
      if (!tubo.visible) return;
      const total = tubo.geometry.index.count;
      tubo.geometry.setDrawRange(0, Math.floor((total * viagem) / 36) * 36);
      tubo.material.opacity = 0.8 * (1 - limitar((local - 0.8) / 0.4));
    });

    const afastado = tempo < 0 ? 1 : 1 - limitar((i === 0 ? viagem : 1) * 1.6);
    aneis.forEach((m, k) => {
      m.rotation.z = (ms / 9000) * (k ? -1 : 1);
      m.material.opacity = afastado * 0.9;
    });

    renderer.render(cena, camera);
  };

  let ultimo = 0;
  const laco = (ms) => {
    if (!leve || ms - ultimo >= 30) {
      ultimo = ms;
      desenhar(ms);
    }
    quadro = visivel ? requestAnimationFrame(laco) : 0;
  };
  const observador = new IntersectionObserver(([e]) => {
    visivel = e.isIntersecting;
    if (visivel && !quadro) {
      posicionarSol();
      quadro = requestAnimationFrame(laco);
    }
  });
  observador.observe(canvas);
  const tamanho = new ResizeObserver(medir);
  tamanho.observe(canvas);
  medir();
  posicionarSol();

  return {
    ir: (t) => (tempo = t),
    destruir() {
      observador.disconnect();
      tamanho.disconnect();
      cancelAnimationFrame(quadro);
      renderer.dispose();
    },
  };
}
