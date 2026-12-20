const $ = (s) => document.querySelector(s);
const materias = [...document.querySelectorAll('.materias li')];

// relógio de Brasília, com segundos
const hora = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
const tique = () => {
  const [h, m, s] = hora.format(new Date()).split(':');
  $('#hm').textContent = `${h}:${m}`;
  $('#seg').textContent = `:${s}`;
};
tique();
setInterval(tique, 1000);

// o menu sai ao descer a página e volta ao subir
let anterior = scrollY;
addEventListener('scroll', () => {
  const passo = scrollY - anterior;
  if (Math.abs(passo) < 6) return;
  anterior = scrollY;
  const preso = !$('#busca').hidden || $('.topo').matches(':focus-within:has(:focus-visible)');
  document.body.classList.toggle('sem-topo', passo > 0 && scrollY > 120 && !preso);
}, { passive: true });

// letreiro: as manchetes duas vezes, para o laço não ter emenda
const manchetes = materias.map((li) => `<span>${li.querySelector('h3').textContent}</span>`).join('');
$('#fita').innerHTML = manchetes + manchetes;
$('#pausa').addEventListener('click', (e) => {
  const parado = document.body.classList.toggle('pausado');
  e.target.textContent = parado ? 'Continuar' : 'Pausar';
  e.target.setAttribute('aria-pressed', parado);
});

// editorias: cada cartão abre ao lado uma notícia da edição
let noMapa = null;
const painel = $('#noticia');
const cartoes = [...document.querySelectorAll('.fone')];
const todas = materias.map((_, i) => i);
const doBrasil = todas.filter((i) => materias[i].querySelector('.local').textContent === 'Brasil');
const doMundo = todas.filter((i) => !doBrasil.includes(i));
const listas = {
  '24h': todas,
  hoje: [...todas].reverse(),
  mundo: doMundo.length > 1 ? [...doMundo.slice(1), doMundo[0]] : doMundo,
  brasil: doBrasil,
};
let canal = null, posicao = 0;

// desenho do país da notícia, com o alvo no local do fato
const desenharPais = (li) => {
  const svg = painel.querySelector('.pais');
  svg.toggleAttribute('hidden', !li);
  if (!li) return;
  const primeiro = Number(li.dataset.bandeiras?.split(',')[0].split(':')[1]) || li.dataset.d.length;
  const partes = li.dataset.d.slice(0, primeiro).match(/M[^M]+/g).map((d) => {
    const n = d.match(/-?[\d.]+/g).map(Number);
    const xs = n.filter((_, i) => !(i % 2)), ys = n.filter((_, i) => i % 2);
    return { d, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  });
  const area = (p) => (p.x1 - p.x0) * (p.y1 - p.y0);
  const maior = partes.reduce((a, b) => (area(b) > area(a) ? b : a));
  const folga = 0.1 * Math.max(maior.x1 - maior.x0, maior.y1 - maior.y0);
  // territórios distantes (Alasca, ilhas) ficam fora para o país não encolher
  const perto = partes.filter((p) => Math.hypot(Math.max(0, p.x0 - maior.x1, maior.x0 - p.x1), Math.max(0, p.y0 - maior.y1, maior.y0 - p.y1)) <= folga);
  const x = Number(li.dataset.lon) + 180, y = 90 - Number(li.dataset.lat);
  const k = Math.cos((Number(li.dataset.lat) * Math.PI) / 180);
  const x0 = Math.min(x, ...perto.map((p) => p.x0)), x1 = Math.max(x, ...perto.map((p) => p.x1));
  const y0 = Math.min(y, ...perto.map((p) => p.y0)), y1 = Math.max(y, ...perto.map((p) => p.y1));
  const t = Math.max((x1 - x0) * k, y1 - y0), m = t * 0.08;
  svg.setAttribute('viewBox', `${x0 * k - m} ${y0 - m} ${(x1 - x0) * k + 2 * m} ${y1 - y0 + 2 * m}`);
  const alvo = [0.085, 0.052, 0.022].map((r) => `<circle cx="${x * k}" cy="${y}" r="${t * r}"/>`).join('');
  // com as divisas, o país é desenhado pelos próprios estados; ficam fora os distantes
  const estados = (li.dataset.divisas?.match(/M[^M]+/g) ?? []).filter((d) => {
    const [ex, ey] = d.match(/-?[\d.]+/g).map(Number);
    return ex >= x0 - m && ex <= x1 + m && ey >= y0 - m && ey <= y1 + m;
  });
  const formas = estados.length ? estados : perto.map((p) => p.d);
  svg.innerHTML = `<path transform="scale(${k} 1)" d="${formas.join('')}"/><g class="alvo">${alvo}</g>`;
};

const mostrar = () => {
  const li = materias[listas[canal][posicao]];
  painel.querySelector('.local').textContent = li?.querySelector('.local').textContent ?? '';
  painel.querySelector('h3').textContent = li?.querySelector('h3').textContent ?? 'Nenhuma notícia deste tema na edição de hoje.';
  desenharPais(li);
  painel.querySelector('.resumo').textContent = li?.dataset.resumo ?? '';
  painel.querySelector('.fonte').textContent = li?.querySelector('.fonte').textContent ?? '';
  painel.querySelector('.outra').hidden = listas[canal].length < 2;
  painel.querySelector('.nomapa').hidden = !li;
};
const fechar = () => {
  painel.hidden = true;
  cartoes.forEach((c) => c.setAttribute('aria-expanded', 'false'));
  canal = null;
};
// a ponta do balão fica no meio do banner aberto
const apontar = () => {
  const aberto = cartoes.find((c) => c.dataset.canal === canal);
  if (!aberto) return;
  const c = aberto.getBoundingClientRect(), p = painel.getBoundingClientRect();
  painel.style.setProperty('--seta', `${c.left + c.width / 2 - p.left}px`);
};
addEventListener('resize', apontar);
cartoes.forEach((cartao, n) => cartao.addEventListener('click', () => {
  if (canal === cartao.dataset.canal) return fechar();
  fechar();
  canal = cartao.dataset.canal;
  posicao = 0;
  cartao.setAttribute('aria-expanded', 'true');
  // no computador abre embaixo dos quatro cartões; no celular, abaixo do par em que ele está
  const depois = matchMedia('(max-width: 760px)').matches ? cartoes[n % 2 ? n : n + 1] : cartoes.at(-1);
  depois.after(painel);
  painel.hidden = false;
  mostrar();
  apontar();
  painel.classList.remove('entra');
  void painel.offsetWidth; // reinicia a animação
  painel.classList.add('entra');
  painel.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); // no celular ele abre abaixo da tela
}));
painel.querySelector('.fechar').addEventListener('click', () => {
  const aberto = cartoes.find((c) => c.dataset.canal === canal);
  fechar();
  aberto?.focus();
});
painel.querySelector('.outra').addEventListener('click', () => {
  posicao = (posicao + 1) % listas[canal].length;
  mostrar();
});
painel.querySelector('.nomapa').addEventListener('click', () => {
  const i = listas[canal][posicao];
  noMapa ? noMapa(i) : materias[i].scrollIntoView({ block: 'center' });
});

// busca nas manchetes da edição
const lupa = $('.lupa'), busca = $('#busca'), campo = busca.querySelector('input'), achados = busca.querySelector('ul');
const semAcento = (t) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const abrirBusca = (abrir) => {
  busca.hidden = !abrir;
  lupa.setAttribute('aria-expanded', abrir);
  if (abrir) {
    listar();
    campo.focus();
  }
};
const listar = () => {
  const termo = semAcento(campo.value.trim());
  const itens = materias.flatMap((li, i) => {
    if (!semAcento(li.textContent + ' ' + (li.dataset.resumo ?? '')).includes(termo)) return [];
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = li.querySelector('h3').textContent;
    b.addEventListener('click', () => {
      abrirBusca(false);
      noMapa ? noMapa(i) : li.scrollIntoView({ block: 'center' });
    });
    const item = document.createElement('li');
    item.append(b);
    return [item];
  });
  if (!itens.length) itens.push(Object.assign(document.createElement('li'), { textContent: 'Nenhuma notícia com esse termo nesta edição.' }));
  achados.replaceChildren(...itens);
};
lupa.addEventListener('click', () => abrirBusca(busca.hidden));
campo.addEventListener('input', listar);
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !busca.hidden) {
    abrirBusca(false);
    lupa.focus();
  }
});

// vinheta
const video = $('#video');
$('#som').addEventListener('click', () => {
  video.muted = false;
  video.currentTime = 0;
  video.play();
});
if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
  video.removeAttribute('autoplay');
  video.pause();
  video.load(); // mostra o pôster com a logo
}

if (window.gsap && window.ScrollTrigger) {
  gsap.registerPlugin(ScrollTrigger);
  // a barra do navegador do celular abre e fecha ao rolar; recalcular a cada vez causava saltos
  ScrollTrigger.config({ ignoreMobileResize: true });
  const mm = gsap.matchMedia();

  mm.add('(prefers-reduced-motion: no-preference)', () => {
    gsap.from('.chamada h1 span, .chamada p, #som', { y: 50, autoAlpha: 0, duration: 0.8, stagger: 0.14, ease: 'power3.out' });
    gsap.to('.progresso', { scaleX: 1, ease: 'none', scrollTrigger: { start: 0, end: 'max', scrub: true } });

    document.documentElement.classList.add('anim');
    const INTRO = 2; // unidades de rolagem em que a logo vira o globo
    const estudio = $('.estudio');
    const tela = $('.tela');
    const roteiro = $('.roteiro');
    let globo, desfeito = false, atual = -1;
    const botoes = materias.map((li, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = li.querySelector('.local').textContent;
      b.setAttribute('aria-label', `Notícia ${i + 1} de ${materias.length}: ${li.querySelector('h3').textContent}`);
      return roteiro.appendChild(b);
    });
    const atualizar = () => {
      globo?.ir(linha.time() - INTRO);
      const i = Math.max(0, Math.min(materias.length - 1, Math.floor((linha.time() - INTRO - 0.5) / 2)));
      if (i === atual) return;
      atual = i;
      botoes.forEach((b, n) => (n === i ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current')));
    };

    const linha = gsap.timeline({
      onUpdate: atualizar,
      scrollTrigger: {
        trigger: estudio,
        start: 'top top',
        end: () => '+=' + (materias.length + 1) * innerHeight * 0.95,
        pin: true,
        scrub: 0.8,
        invalidateOnRefresh: true,
      },
    });

    // o texto sai, a logo vai para o centro, se dissolve no globo
    const escala = () => (Math.min(estudio.clientWidth, estudio.clientHeight) * 0.3 * 1.12) / (tela.offsetWidth * 0.47);
    linha
      .to('.chamada', { autoAlpha: 0, x: () => (innerWidth > 760 ? -120 : 0), y: () => (innerWidth > 760 ? 0 : 80), duration: 0.6 }, 0)
      .to(tela, {
        x: () => estudio.clientWidth / 2 - (tela.offsetLeft + tela.offsetWidth / 2),
        y: () => estudio.clientHeight / 2 - (tela.offsetTop + tela.offsetHeight / 2),
        scale: escala,
        duration: 0.9,
        ease: 'power2.inOut',
      }, 0.1)
      .to(tela, { autoAlpha: 0, duration: 0.5, ease: 'power1.inOut' }, 1.0)
      .fromTo('#globo', { opacity: 0 }, { opacity: 1, duration: 0.5 }, 1.05)
      .fromTo('.cartao, .roteiro', { autoAlpha: 0, x: -60 }, { autoAlpha: 1, x: 0, duration: 0.35, stagger: 0.1 }, INTRO - 0.3);

    materias.forEach((li, i) => {
      const t = INTRO + i * 2;
      const [local, titulo, fonte] = li.children;
      linha
        .set(li, { autoAlpha: 1 }, t + 0.75)
        .fromTo(local, { xPercent: -100, autoAlpha: 0 }, { xPercent: 0, autoAlpha: 1, duration: 0.2, ease: 'power3.out' }, t + 0.75)
        .fromTo(titulo, { clipPath: 'inset(0% 100% 0% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: 0.35, ease: 'power3.inOut' }, t + 0.85)
        .fromTo(fonte, { y: -14, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.2 }, t + 1.1);
      if (i < materias.length - 1) linha.to(li, { autoAlpha: 0, x: 60, duration: 0.2 }, t + 1.8);
    });
    linha.to({}, { duration: 0.6 });
    atualizar();

    const irPara = (i) => {
      const st = linha.scrollTrigger;
      scrollTo({ top: st.start + (st.end - st.start) * ((INTRO + i * 2 + 1.5) / linha.duration()), behavior: 'smooth' });
    };
    botoes.forEach((b, i) => b.addEventListener('click', () => irPara(i)));
    noMapa = irPara;
    const aoMenu = (e) => {
      e.preventDefault();
      irPara(0);
    };
    const menu = [...document.querySelectorAll('a[href="#escalada"]')];
    menu.forEach((a) => a.addEventListener('click', aoMenu));

    import('./globo.js')
      .then(({ criarGlobo }) => criarGlobo($('#globo'), materias))
      .then((g) => {
        if (desfeito) return g.destruir();
        globo = g;
        atualizar();
      })
      .catch((erro) => console.warn('Globo 3D indisponível:', erro.message));

    return () => {
      desfeito = true;
      noMapa = null;
      menu.forEach((a) => a.removeEventListener('click', aoMenu));
      globo?.destruir();
      document.documentElement.classList.remove('anim');
      roteiro.replaceChildren();
    };
  });

  // os links do topo precisam dos espaços de rolagem já calculados
  document.readyState === 'complete' ? ScrollTrigger.refresh() : addEventListener('load', () => ScrollTrigger.refresh());
}

// monitor de vídeos: toca na própria página; os mais recentes trocam o destaque
const monitor = document.querySelector('.monitor');
const tocar = (id, titulo) => {
  const quadro = document.createElement('iframe');
  quadro.src = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`;
  quadro.title = titulo;
  quadro.allow = 'accelerometer; autoplay; encrypted-media; picture-in-picture';
  quadro.allowFullscreen = true;
  quadro.referrerPolicy = 'strict-origin-when-cross-origin';
  monitor.querySelector('.tocador').replaceChildren(quadro);
};
monitor?.addEventListener('click', (e) => {
  const alvo = e.target.closest('[data-video]');
  if (!alvo || e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault();
  const titulo = monitor.querySelector('.ficha h3');
  if (alvo.tagName === 'A') {
    titulo.textContent = alvo.textContent.trim();
    monitor.querySelector('.assistir').href = alvo.href;
  }
  tocar(alvo.dataset.video, titulo.textContent);
  if (alvo.tagName === 'A') monitor.querySelector('.tocador').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
});

// rodapé: os nomes das editorias abrem o card correspondente
document.querySelectorAll('[data-abrir]').forEach((link) => link.addEventListener('click', () => {
  const card = document.querySelector(`.fone[data-canal="${link.dataset.abrir}"]`);
  if (card.getAttribute('aria-expanded') !== 'true') card.click();
}));
// o letreiro sai quando o rodapé aparece e volta quando ele sai da tela
new IntersectionObserver(([e]) => document.body.classList.toggle('sem-letreiro', e.isIntersecting), { rootMargin: '0px 0px -60px 0px' })
  .observe(document.querySelector('.rodape-site'));

// voltar ao início: seta no canto e a marca do menu e do rodapé
const seta = document.querySelector('.ao-topo');
document.querySelectorAll('.marca, .selo-marca, .ao-topo').forEach((el) => el.addEventListener('click', (e) => {
  if (e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault();
  history.replaceState(null, '', location.pathname + location.search);
  scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}));
const verSeta = () => seta.classList.toggle('visivel', scrollY > innerHeight * 0.8);
addEventListener('scroll', verSeta, { passive: true });
verSeta();
