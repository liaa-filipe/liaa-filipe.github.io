// Demo, como linha do tempo: o problema, os dois pedidos, o que o metodo faz,
// o resultado, a conferencia numero a numero, a avaliacao e a oficina.
//
// Os dois documentos sao os arquivos reais do projeto, empacotados por
// site/dados/empacotar.js. Quem decide se um numero tem origem e o MESMO
// extrator que o verificador e a contagem usam (motor/scripts/numeros.js,
// carregado como window.Numeros), aplicado igual aos dois lados: a cor de
// cada numero na tela nao e escolhida a mao.
(() => {
"use strict";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const N = window.Numeros;
const calmo = matchMedia("(prefers-reduced-motion: reduce)").matches;

const estado = { casos: [], dados: null, secao: 1, cache: null, vistos: { a: new Set(), b: new Set() }, etapa: null };

// --------------------------------------------------------------- numeros
// Mascara do mesmo tamanho: troca cada trecho mascarado por espacos, para as
// posicoes dos numeros continuarem valendo no texto original.
function mascarar(frase) {
  let s = frase;
  for (const [re] of N.MASCARAS) s = s.replace(new RegExp(re.source, re.flags), (m) => " ".repeat(m.length));
  return s;
}

// Acha os numeros de um paragrafo, com a origem de cada um, pela mesma regra
// do extrator: a frase cita fato, ou declara decisao de produto, ou nada.
function numerosDe(par, emAberto) {
  const achados = [];
  const re = /(?<=[.;])\s+/g;
  let ini = 0, m;
  const cortes = [];
  while ((m = re.exec(par))) { cortes.push([ini, m.index]); ini = m.index + m[0].length; }
  cortes.push([ini, par.length]);
  for (const [a, b] of cortes) {
    const frase = par.slice(a, b);
    const mask = mascarar(frase);
    const ids = [...frase.matchAll(/\[\^([^\]]+)\]/g)].map((x) => x[1]);
    const origem = emAberto ? "aberta" : ids.length ? "citacao" : N.DECISAO.test(frase) ? "decisao" : null;
    const p = new RegExp(N.PADRAO.source, "g");
    let k;
    while ((k = p.exec(mask))) achados.push({ ini: a + k.index, fim: a + k.index + k[0].length, numero: k[0], origem, ids, frase });
    if (N.PALAVRAS) {
      const w = new RegExp(N.PALAVRAS.source, N.PALAVRAS.flags);
      while ((k = w.exec(mask))) achados.push({ ini: a + k.index, fim: a + k.index + k[0].length, numero: k[0], origem, ids, frase, extenso: true });
    }
  }
  achados.sort((x, y) => x.ini - y.ini);
  return achados;
}

const classe = (o) => (o === "citacao" ? "citado" : o === "decisao" || o === "aberta" ? "decisao" : "semfonte");

// --------------------------------------------------------------- markdown
function inline(s) {
  return esc(s)
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>")
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\[\^([^\]]+)\]/g, '<sup class="cit">[fato]</sup>');
}

// Markdown simples, para a mensagem do pedido direto: titulos, listas,
// citacao, bloco de codigo e paragrafos.
function mdSimples(md) {
  const out = [];
  let lista = null, par = [], cod = null;
  const fechaPar = () => { if (par.length) out.push(`<p>${inline(par.join(" "))}</p>`); par = []; };
  const fechaLista = () => { if (lista) out.push(`<${lista.t}>${lista.itens.map((i) => `<li>${inline(i)}</li>`).join("")}</${lista.t}>`); lista = null; };
  for (const linha of String(md).split("\n")) {
    if (cod !== null) { if (/^```/.test(linha)) { out.push(`<pre>${esc(cod.join("\n"))}</pre>`); cod = null; } else cod.push(linha); continue; }
    if (/^```/.test(linha)) { fechaPar(); fechaLista(); cod = []; continue; }
    let m;
    if ((m = linha.match(/^#{1,6}\s+(.*)/))) { fechaPar(); fechaLista(); out.push(`<h6>${inline(m[1])}</h6>`); continue; }
    if ((m = linha.match(/^>\s?(.*)/))) { fechaPar(); fechaLista(); out.push(`<blockquote>${inline(m[1])}</blockquote>`); continue; }
    if ((m = linha.match(/^\s*([-*]|\d+\.)\s+(.*)/))) {
      fechaPar();
      const t = /\d/.test(m[1]) ? "ol" : "ul";
      if (!lista || lista.t !== t) { fechaLista(); lista = { t, itens: [] }; }
      lista.itens.push(m[2]); continue;
    }
    if (/^\s*$/.test(linha)) { fechaPar(); fechaLista(); continue; }
    if (lista && /^\s+/.test(linha)) { lista.itens[lista.itens.length - 1] += " " + linha.trim(); continue; }
    fechaLista(); par.push(linha.trim());
  }
  fechaPar(); fechaLista();
  return out.join("");
}

// destaca um numero num HTML ja formatado, sem mexer dentro das tags
function destacar(html, numero) {
  const cru = String(numero).replace(/^R\$ ?/, "").replace(/%$/, "");
  const re = new RegExp("(?<![\\d.,\\p{L}])(" + cru.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")(?![\\d\\p{L}]|[.,]\\d)", "giu");
  return html.split(/(<[^>]+>)/).map((p) => (p.startsWith("<") ? p : p.replace(re, "<mark>$1</mark>"))).join("");
}

// Renderiza um bloco de markdown com os numeros virando botoes.
function bloco(md, emAberto) {
  const nums = numerosDe(md, emAberto);
  let s = md;
  for (let i = nums.length - 1; i >= 0; i--) s = s.slice(0, nums[i].ini) + "\u0001" + i + "\u0002" + s.slice(nums[i].fim);
  const volta = (html) => html.replace(/\u0001(\d+)\u0002/g, (_, i) =>
    `<button class="num ${classe(nums[i].origem)}" data-k="${i}">${esc(nums[i].numero)}</button>`);
  let html;
  const linhas = s.split("\n");
  if (/^\s*\|/.test(linhas[0])) {
    const rows = linhas.filter((l) => /^\s*\|/.test(l) && !/^\s*\|[\s|:-]+\|\s*$/.test(l));
    html = '<div class="tabwrap"><table>' + rows.map((l, r) => {
      const t = r === 0 ? "th" : "td";
      return "<tr>" + l.trim().replace(/^\||\|$/g, "").split("|").map((c) => `<${t}>${inline(c.trim())}</${t}>`).join("") + "</tr>";
    }).join("") + "</table></div>";
  } else if (/^\s*[-*]\s/.test(linhas[0])) {
    html = "<ul>" + s.split(/\n(?=\s*[-*]\s)/).map((li) => `<li>${inline(li.replace(/^\s*[-*]\s+/, "").replace(/\n\s*/g, " "))}</li>`).join("") + "</ul>";
  } else if (/^###\s/.test(linhas[0])) {
    html = `<h4>${inline(linhas[0].replace(/^###\s+/, ""))}</h4>` + (linhas.length > 1 ? `<p>${inline(linhas.slice(1).join(" "))}</p>` : "");
  } else {
    html = `<p>${inline(s.replace(/\n\s*/g, " "))}</p>`;
  }
  return { html: volta(html), nums };
}

// Uma secao inteira: HTML com botoes numerados de 0..n e a lista de numeros.
function secaoHTML(secao, lado) {
  if (!secao) return { html: '<p class="maisl">o documento não tem esta seção</p>', nums: [] };
  const emAberto = /Perguntas em aberto/i.test(secao.titulo);
  const partes = [], nums = [];
  for (const b of secao.md.split(/\n\s*\n/).filter((x) => x.trim() && x.trim() !== "---")) {
    const r = bloco(b.trim(), emAberto);
    const base = nums.length;
    partes.push(r.html.replace(/data-k="(\d+)"/g, (_, i) => `data-lado="${lado}" data-i="${base + Number(i)}"`));
    nums.push(...r.nums);
  }
  return { html: partes.join(""), nums };
}

// --------------------------------------------------------------- inicio
function ver(el, fn, lim = 0.3) {
  if (calmo || !("IntersectionObserver" in window)) return fn();
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { fn(); io.disconnect(); } }), { threshold: lim });
  io.observe(el);
}

// barra de passos e bolinhas da linha do tempo acompanham a rolagem
let marcarPassos = () => {};
function acompanharPassos() {
  const links = [...document.querySelectorAll("#trilho a")];
  const secs = links.map((a) => document.querySelector(a.getAttribute("href")));
  marcarPassos = () => {
    const y = window.scrollY + window.innerHeight * 0.35;
    let atual = -1;
    secs.forEach((s, i) => { if (!s.classList.contains("fechado") && s.offsetTop <= y) atual = i; });
    links.forEach((a, i) => {
      a.classList.toggle("on", i === atual);
      a.classList.toggle("feito", i < atual);
      a.classList.toggle("trancado", secs[i].classList.contains("fechado"));
    });
    secs.forEach((s, i) => s.classList.toggle("on", i <= atual));
    const on = links[atual];
    if (on) { const t = $("trilho"); const x = on.offsetLeft - t.clientWidth / 2 + on.clientWidth / 2; if (Math.abs(t.scrollLeft - x) > 40) t.scrollLeft = x; }
  };
  window.addEventListener("scroll", marcarPassos, { passive: true });
  marcarPassos();
}

// Sequencia: cada passo comeca fechado e abre pelo botao do passo anterior.
function abrir(id, rolar = true) {
  const s = $(id);
  if (!s) return;
  if (s.classList.contains("fechado")) {
    s.classList.remove("fechado");
    if (!calmo) { s.classList.add("abrindo"); setTimeout(() => s.classList.remove("abrindo"), 700); }
  }
  document.querySelectorAll(`.prox[data-abre="${id}"]`).forEach((b) => b.classList.add("usado"));
  marcarPassos();
  if (rolar) requestAnimationFrame(() => s.scrollIntoView({ behavior: calmo ? "auto" : "smooth" }));
}
function abrirTudo() {
  ["s2", "s3", "s4", "s5", "s6", "s7", "arquitetura"].forEach((id) => abrir(id, false));
  if (estado.mostrarTodas) estado.mostrarTodas();
}

async function iniciar() {
  estado.casos = await (await fetch("dados/casos.json", { cache: "no-cache" })).json();
  $("casos").innerHTML = estado.casos.map((c, i) =>
    `<button class="caso" data-i="${i}" aria-pressed="false"><span class="k">problema ${i + 1}</span><p class="d">“${esc(c.enunciado)}”</p></button>`).join("");
  $("casos").addEventListener("click", (e) => {
    const b = e.target.closest(".caso");
    if (b) carregar(Number(b.dataset.i)).then(() => abrir("s2"));
  });
  document.querySelectorAll(".prox").forEach((b) => b.addEventListener("click", () => abrir(b.dataset.abre)));
  $("verTudo").addEventListener("click", () => { abrirTudo(); $("s2").scrollIntoView({ behavior: calmo ? "auto" : "smooth" }); });
  $("secoes").addEventListener("click", (e) => { const b = e.target.closest(".sec"); if (b) { estado.secao = Number(b.dataset.n); desenharDocs(); } });
  $("raio").addEventListener("change", (e) => { $("docA").classList.toggle("raio", e.target.checked); $("docB").classList.toggle("raio", e.target.checked); });
  $("soDif").addEventListener("change", (e) => $("reg").classList.toggle("so", e.target.checked));
  $("dlgFecha").addEventListener("click", () => $("dlg").close());
  $("dlg").addEventListener("click", (e) => { if (e.target === $("dlg")) $("dlg").close(); });
  document.addEventListener("click", abrirNumero);
  // link interno para um passo ainda fechado abre o passo antes de rolar;
  // etiqueta de arquivo leva a caixa da arquitetura, que pisca
  document.addEventListener("click", (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a) return;
    const alvo = document.querySelector(a.getAttribute("href"));
    if (!alvo) return;
    const sec = alvo.closest(".st, .arqsec");
    if (sec && sec.classList.contains("fechado")) {
      e.preventDefault();
      abrir(sec.id, false);
      requestAnimationFrame(() => alvo.scrollIntoView({ behavior: calmo ? "auto" : "smooth", block: alvo.classList.contains("cx") ? "center" : "start" }));
    }
    if (alvo.classList.contains("cx")) setTimeout(() => { alvo.classList.add("flash"); setTimeout(() => alvo.classList.remove("flash"), 1600); }, 400);
  });
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  const params = new URLSearchParams(location.search);
  const pedido = params.get("caso");
  await carregar(Math.max(0, estado.casos.findIndex((c) => c.id === pedido)), true);
  acompanharPassos();
  // quem chega por link direto (#arquitetura, ?tudo) ve tudo aberto
  if (params.has("tudo") || (location.hash && location.hash !== "#s1")) {
    abrirTudo();
    const alvo = location.hash && document.querySelector(location.hash);
    if (alvo) setTimeout(() => alvo.scrollIntoView({ behavior: "instant" }), 150);
  } else if (pedido) {
    abrir("s2", false);
  }
}

async function carregar(i, inicio) {
  const escolhido = !inicio || new URLSearchParams(location.search).has("caso");
  [...$("casos").children].forEach((b, k) => b.setAttribute("aria-pressed", String(escolhido && k === i)));
  const c = estado.casos[i];
  estado.dados = await (await fetch("dados/" + c.arquivo, { cache: "no-cache" })).json();
  if (!inicio) history.replaceState(null, "", "?caso=" + encodeURIComponent(c.id));
  estado.secao = 1;
  estado.vistos = { a: new Set(), b: new Set() };
  const d = estado.dados;
  estado.cache = {
    a: Object.fromEntries(d.pipeline.prd.secoes.map((s) => [s.n, secaoHTML(s, "a")])),
    b: Object.fromEntries(d.pipeline.prd.secoes.map((s) => [s.n, secaoHTML(d.baseline.prd.secoes.find((x) => x.n === s.n), "b")])),
  };
  desenharConversas();
  desenharFluxo();
  desenharPlacar();
  desenharDocs();
  desenharNotas();
}

// --------------------------------------------------------------- 2. os dois pedidos
function desenharConversas() {
  const d = estado.dados;
  const nq = d.baseline.consultas.length;
  $("chatB").innerHTML = `
    <div class="bal sis">você manda <b>uma mensagem</b></div>
    <div class="bal eu"><small>você</small><div class="prompt" id="prompt">${mdSimples(d.baseline.briefing)}</div>
      <button class="abrir" id="abrirPrompt">ver a mensagem inteira</button></div>
    <div class="bal ele"><small>modelo</small>Consulta a base ${nq} vezes e escreve o documento.</div>
    <div class="bal sis">fim · <b>1</b> mensagem, nenhuma regra sobre números</div>`;
  $("abrirPrompt").onclick = () => {
    const p = $("prompt"), ab = p.classList.toggle("aberto");
    $("abrirPrompt").textContent = ab ? "recolher" : "ver a mensagem inteira";
  };
  // o lado do PRD2Spec anda uma pergunta por clique
  const ps = (d.pipeline.enquadramento && d.pipeline.enquadramento.perguntas) || [];
  $("chatA").innerHTML = `<div class="bal sis vis">o método pergunta <b>uma de cada vez</b></div>` +
    ps.map((x, k) => `<div class="bal ele" data-p="${k}"><small>PRD2Spec · pergunta ${x.n} de ${ps.length}</small>${esc(x.pergunta)}</div>
      <div class="bal eu" data-p="${k}"><small>time de produto</small>${inline(x.resposta)}</div>`).join("") +
    `<div class="bal sis" data-p="${ps.length}">“não sei” vira pergunta em aberto · agora o método começa a trabalhar</div>
    <div class="seguir" id="seguirChat"><button id="proxPerg">próxima pergunta</button><button class="vertudo" id="todasPerg" style="margin:0">ver todas</button></div>`;
  let vista = 0;
  const mostrar = (ate) => {
    vista = Math.min(ate, ps.length);
    $("chatA").querySelectorAll("[data-p]").forEach((b) => {
      const k = Number(b.dataset.p);
      const vis = k < vista || (k === vista && b.classList.contains("ele"));
      // a pergunta seguinte entra depois da resposta
      b.style.animationDelay = calmo ? "0ms" : (b.classList.contains("ele") && k === vista && vista > 0 ? "350ms" : "0ms");
      b.classList.toggle("vis", vis || (k === ps.length && vista >= ps.length));
    });
    if (vista >= ps.length) $("seguirChat").remove();
    else $("proxPerg").textContent = `responder e ir para a pergunta ${vista + 2 > ps.length ? ps.length : vista + 2}`;
    if (vista === ps.length - 1) $("proxPerg").textContent = "responder a última";
  };
  $("proxPerg").onclick = () => mostrar(vista + 1);
  $("todasPerg").onclick = () => mostrar(ps.length);
  estado.mostrarTodas = () => { if ($("seguirChat")) mostrar(ps.length); };
  mostrar(0);
  const el = $("chatB");
  el.classList.remove("on");
  el.querySelectorAll(".bal").forEach((b, k) => { b.style.transitionDelay = calmo ? "0ms" : k * 160 + "ms"; });
  ver(el, () => el.classList.add("on"), 0.15);
}

// --------------------------------------------------------------- 3. o metodo trabalha
const CHECAGENS = [
  ["V1", "Toda marca leva a um fato completo"], ["V2", "As oito partes, na ordem"], ["V3", "Nenhum número sem origem"],
  ["V4", "Toda regra diz o que faz, quando está pronta e quando não vale"], ["V5", "Nenhum fato esquecido"], ["V6", "Dá para testar se ficou pronto"],
  ["V7", "Toda dúvida diz quem responde"], ["V8", "Todo risco diz como perceber e o que fazer"], ["V9", "Diz o período dos dados, com datas"],
  ["V10", "A meta tem número e prazo"], ["V11", "O fato citado tem o número"], ["V12", "Toda palavra técnica explicada"],
];
const ETAPAS = ["regras", "consultas", "fatos", "checagens", "revisor", "doc"];
const NOME_ETAPA = { regras: "as regras", consultas: "as consultas", fatos: "os fatos", checagens: "a conferência", revisor: "o revisor", doc: "o documento" };
const REGRAS = [
  ["pesquisar antes", "Nenhum texto antes das consultas à base."],
  ["uma pergunta por consulta", "Para cada resultado virar um fato só."],
  ["todo número cita um fato", "Na mesma frase, não no fim do parágrafo."],
  ["escolha é escolha", "Limite ou meta escolhidos dizem “decisão de produto”."],
  ["parte não é causa", "Comparar com quem está fora do grupo antes de dizer “causa”."],
  ["não sei vira pergunta", "O que falta vai para a seção 8, com quem responderia."],
];

function desenharFluxo() {
  const d = estado.dados, pv = d.resultado.proveniencia;
  const nd = (id, v, r, f, extra = "") => `<button class="nd ${extra}" data-e="${id}" aria-pressed="false"><span class="v">${v}</span><span class="r">${r}</span>${f ? `<span class="f">${f}</span>` : ""}</button>`;
  const seta = '<span class="seta"></span>';
  $("fluxoA").innerHTML = [
    nd("regras", 6, "regras que o escritor segue", "escritor.md"), seta,
    nd("consultas", d.pipeline.consultas.length, "consultas à base, uma pergunta cada"), seta,
    nd("fatos", d.pipeline.fatos.length, "fatos: de onde, de quem, o que, quando"), seta,
    nd("checagens", 12, "checagens por um programa", "sem IA"), seta,
    nd("revisor", "1", "revisor que não viu nada disso", "outra IA"), seta,
    nd("doc", `${pv.pipeline.total - pv.pipeline.sem_fonte}/${pv.pipeline.total}`, "números com origem", "", "fim"),
  ].join("");
  $("diretoQ").textContent = `${d.baseline.consultas.length} consultas, nenhum fato`;
  const f = $("fluxoA");
  f.classList.remove("on");
  f.querySelectorAll(".nd,.seta").forEach((el, k) => { el.style.transitionDelay = calmo ? "0ms" : k * 70 + "ms"; });
  ver(f, () => f.classList.add("on"), 0.4);
  f.onclick = (e) => { const b = e.target.closest(".nd"); if (b) etapa(b.dataset.e); };
  etapa(estado.etapa || "regras");
}

const nomeQ = (arq) => String(arq || "").replace(/\.sql$/, "").replace(/^(q?\d+)-/, "$1 · ").replace(/-/g, " ");

function mostrarConsulta(q) {
  const cols = q.colunas || [], lin = (q.linhas || []).slice(0, 6);
  $("qDet").innerHTML = `<div class="sqlbox">${esc(q.sql)}</div>` +
    (cols.length ? `<div class="tabwrap"><table class="res"><thead><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${lin.map((l) => `<tr>${l.map((v) => `<td>${esc(v)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
      <p class="maisl">resultado guardado quando o documento foi escrito${q.total > 6 ? ` · ${q.total} linhas, mostrando 6` : ""}</p>` : "");
}

function etapa(id) {
  estado.etapa = id;
  document.querySelectorAll(".nd").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.e === id)));
  const d = estado.dados, p = $("painel");
  const cab = (t, arq) => `<h4>${t}</h4><a class="arq" href="#${arq[1]}">${arq[0]}</a>`;
  if (id === "regras") {
    p.innerHTML = cab("O escritor recebe as respostas e as regras do método", ["motor/agents/escritor.md", "cx-escritor"]) +
      `<ul class="regras">${REGRAS.map(([t, s]) => `<li><b>${esc(t)}</b>${esc(s)}</li>`).join("")}</ul>`;
  } else if (id === "consultas") {
    const lista = d.pipeline.consultas;
    p.innerHTML = cab("Cada consulta responde uma pergunta sobre a base", ["casos/…/consultas/*.sql", "cx-base"]) +
      `<div class="chips">${lista.map((q, k) => `<button class="chip" data-q="${k}" aria-pressed="${k === 0}">${esc(nomeQ(q.arquivo))}</button>`).join("")}</div><div id="qDet"></div>`;
    p.querySelector(".chips").onclick = (e) => {
      const c = e.target.closest(".chip"); if (!c) return;
      p.querySelectorAll(".chip").forEach((x) => x.setAttribute("aria-pressed", String(x === c)));
      mostrarConsulta(lista[Number(c.dataset.q)]);
    };
    if (lista.length) mostrarConsulta(lista[0]);
  } else if (id === "fatos") {
    p.innerHTML = cab("Cada resultado vira um fato", ["casos/…/fatos/*.md", "cx-fatos"]) + `<div class="fatos">${d.pipeline.fatos.map((f) =>
      `<div><b>${esc(String(f.titulo).replace(/^F-/, "").replace(/-/g, " "))} · ${esc(nomeQ(f.consulta).split(" · ")[0])}</b><p>${inline(f.afirmacao)}</p></div>`).join("")}</div>`;
  } else if (id === "checagens") {
    p.innerHTML = cab("Um programa confere o documento. Se uma falhar, ele volta.", ["motor/scripts/verificar.js", "cx-verif"]) + `<ul class="ck">${CHECAGENS.map(([c, t], k) =>
      `<li style="animation-delay:${calmo ? 0 : k * 55}ms"><span>${c}</span>${esc(t)}<i>✓</i></li>`).join("")}</ul>
      <p class="maisl" style="margin:14px 0 0">este documento: 0 erros, 0 avisos</p>`;
  } else if (id === "revisor") {
    p.innerHTML = cab("Outra IA lê só o documento", ["motor/agents/revisor.md", "cx-rev"]) +
      `<ul class="regras">${[["o que falta", "O que o documento deveria responder e não responde."], ["número sem dono", "Abre o fato e confere se ele sustenta a frase."], ["palavra de dentro", "Termo que só quem escreveu entende."], ["parece causa", "Ligação apresentada como causa sem prova."]]
        .map(([t, s]) => `<li><b>${t}</b>${s}</li>`).join("")}</ul><p class="maisl" style="margin:12px 0 0">o escritor corrige o que ele aponta, e o script confere de novo</p>`;
  } else if (id === "doc") {
    p.innerHTML = `<h4>O documento final</h4><p class="t" style="margin:0">Todo número leva a uma consulta.</p>`;
  }
  // anda para a proxima etapa sem precisar mirar no quadro
  const i = ETAPAS.indexOf(id);
  if (i < ETAPAS.length - 1) {
    p.insertAdjacentHTML("beforeend", `<div class="seguir"><button data-e="${ETAPAS[i + 1]}">próxima etapa: ${NOME_ETAPA[ETAPAS[i + 1]]} →</button><small>${i + 1} de ${ETAPAS.length}</small></div>`);
    p.querySelector(".seguir button").onclick = (e) => etapa(e.target.dataset.e);
  }
}

// --------------------------------------------------------------- 4. resultado
function desenharPlacar() {
  const pv = estado.dados.resultado.proveniencia;
  const comA = pv.pipeline.total - pv.pipeline.sem_fonte, comB = pv.baseline.total - pv.baseline.sem_fonte;
  $("gA").innerHTML = `<span id="contaA">${comA}</span><small> de ${pv.pipeline.total}</small>`;
  $("gB").innerHTML = `${comB}<small> de ${pv.baseline.total}</small>`;
  for (const [id, n] of [["wafA", pv.pipeline.total], ["wafB", pv.baseline.total]]) {
    const w = $(id);
    w.classList.remove("on");
    w.innerHTML = Array.from({ length: n }, (_, k) => `<i style="transition-delay:${calmo ? 0 : Math.min(k * 2.2, 700)}ms"></i>`).join("");
    ver(w, () => requestAnimationFrame(() => w.classList.add("on")), 0.2);
  }
  ver($("gA"), () => {
    if (calmo) return;
    const el = $("contaA"), t0 = performance.now();
    const passo = (t) => { const k = Math.min(1, (t - t0) / 900); el.textContent = Math.round(comA * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(passo); };
    requestAnimationFrame(passo);
  });
}

// --------------------------------------------------------------- 5. documentos
function desenharDocs() {
  const d = estado.dados, ca = estado.cache.a, cb = estado.cache.b;
  const pts = (nums, lado) => nums.map((n) => `<i class="${lado === "a" ? (n.origem === "citacao" ? "a" : "d") : n.origem ? "d" : "b"}"></i>`).join("");
  $("secoes").innerHTML = d.pipeline.prd.secoes.map((s) =>
    `<button class="sec" data-n="${s.n}" aria-pressed="${s.n === estado.secao}" title="${esc(s.titulo)}">
      <span class="nm"><b>${s.n}</b>${esc(s.titulo)}</span>
      <span class="pts">${pts(cb[s.n].nums, "b")}</span><span class="pts">${pts(ca[s.n].nums, "a")}</span></button>`).join("");
  const sa = ca[estado.secao], sb = cb[estado.secao];
  $("docA").innerHTML = sa.html;
  $("docB").innerHTML = sb.html;
  $("palA").textContent = `seção ${estado.secao} · ${sa.nums.length} números`;
  $("palB").textContent = `seção ${estado.secao} · ${sb.nums.length} números`;
  for (const lado of ["a", "b"]) {
    document.querySelectorAll(`#doc${lado.toUpperCase()} .num`).forEach((b) => {
      if (estado.vistos[lado].has(estado.secao + ":" + b.dataset.i)) b.classList.add("visto");
    });
  }
  $("docA").scrollTop = $("docB").scrollTop = 0;
  contar();
}

function contar() {
  const a = estado.vistos.a.size, b = estado.vistos.b.size;
  $("contador").textContent = a + b ? `você seguiu ${b} número(s) do pedido direto e ${a} do PRD2Spec` : "";
}

// --------------------------------------------------------------- gaveta
function fatoDe(id) {
  const d = estado.dados.pipeline, alvo = d.prd.citacoes[id];
  return alvo ? d.fatos.find((f) => f.ancora === alvo.split("#")[1]) : null;
}
const consultaDe = (f) => estado.dados.pipeline.consultas.find((x) => x.arquivo === f.consulta);

function abrirNumero(e) {
  const btn = e.target.closest("button.num");
  if (!btn) return;
  const lado = btn.dataset.lado;
  const n = estado.cache[lado][estado.secao].nums[Number(btn.dataset.i)];
  if (!n) return;
  estado.vistos[lado].add(estado.secao + ":" + btn.dataset.i);
  btn.classList.add("visto");
  contar();

  $("dlgN").textContent = n.numero;
  $("dlgL").innerHTML = lado === "a" ? '<span class="ok">PRD2Spec</span>' : '<span class="no">pedido direto</span>';
  const frase = `<p class="cit-frase ${lado}">${destacar(inline(n.frase), n.numero)}</p>`;
  const passo1 = (cls) => `<li class="${cls}"><span class="no-b ${cls === "quebra" ? "x" : cls === "cinza" ? "c" : ""}">1</span><h5>no documento</h5>${frase}</li>`;

  if (n.origem === "citacao") {
    const fatos = [...new Set(n.ids)].map(fatoDe).filter(Boolean);
    $("dlgIn").innerHTML = `<ol class="trilha">${passo1("")}` + fatos.map((f, k) => {
      const q = consultaDe(f);
      return `<li><span class="no-b">2</span><h5>o fato que a frase cita${fatos.length > 1 ? ` · ${k + 1} de ${fatos.length}` : ""}</h5>
          <div class="cartao"><p>${n.extenso ? inline(f.afirmacao) : destacar(inline(f.afirmacao), n.numero)}</p>
            <div class="campos">
              <div><b>de onde</b>${inline(f.fonte || "")}</div><div><b>de quem</b>${inline(f.escopo || "")}</div>
              <div><b>o que contou</b>${inline(f.grao || "")}</div><div><b>quando</b>${esc(f.data || "")}</div>
            </div></div></li>
        <li><span class="no-b">3</span><h5>a consulta · ${esc(nomeQ(f.consulta))}</h5>
          <details class="sq"><summary>ver o SQL</summary><div class="sqlbox">${esc((q && q.sql) || f.sql || "não disponível")}</div></details></li>
        <li><span class="no-b">4</span><h5>rodar de novo, agora, na base real</h5><div id="rodar${k}"></div></li>`;
    }).join("") + `</ol>` +
      (n.extenso ? `<p class="nota-g">Número escrito por extenso. O fato traz o algarismo.</p>` : "");
    fatos.forEach((f, k) => {
      const q = consultaDe(f);
      if (window.prepararExecucao) window.prepararExecucao(q ? { ...f, sql: q.sql } : f, q, $("rodar" + k));
    });
  } else if (n.origem === "decisao" || n.origem === "aberta") {
    const dec = n.origem === "decisao";
    $("dlgIn").innerHTML = `<ol class="trilha">${passo1("cinza")}
      <li><span class="no-b c">=</span><h5>${dec ? "decisão de produto" : "pergunta em aberto"}</h5>
        <div class="cartao"><p>${dec ? "Escolhido, não medido. A própria frase diz isso: é para discutir, não para conferir."
          : "Está na lista do que o documento ainda não sabe, com quem responderia."}</p></div></li></ol>`;
  } else {
    const nq = estado.dados.baseline.consultas.length;
    $("dlgIn").innerHTML = `<ol class="trilha">${passo1("quebra")}
      <li><span class="no-b x">?</span><h5>a trilha acaba aqui</h5>
        <div class="perg"><span>de qual consulta?</span><span>de quais pedidos?</span><span>contado como?</span><span>de quando?</span></div>
        <p class="nota-g">${lado === "b" ? `Este documento consultou a base ${nq} vezes. Nenhuma frase diz qual consulta deu qual número.` : "A frase não cita fato e não diz que o número foi escolhido."}</p></li></ol>`;
  }
  $("dlg").showModal();
  $("dlg").querySelector(".gin").scrollTop = 0;
}

// --------------------------------------------------------------- 6. avaliacao
function faixa(nota) {
  const ms = ["opus", "sonnet"].map((j) => nota[j].mediana);
  const a = Math.min(...ms), b = Math.max(...ms);
  return a === b ? String(a) : `${a}–${b}`;
}

function desenharNotas() {
  const ru = estado.dados.resultado.rubrica;
  if (!ru) return;
  $("notaA").innerHTML = `${faixa(ru.nota.pipeline)}<small> de 17</small>`;
  $("notaB").innerHTML = `${faixa(ru.nota.baseline)}<small> de 17</small>`;
  const cor = (v, t, c) => `background:color-mix(in srgb, var(${c}) ${Math.round(6 + 84 * v / t)}%, var(--sunk)); color:${v / t > .6 ? "#fff" : "var(--ink)"}`;
  const grupos = {};
  ru.itens.forEach((it, k) => (grupos[it.bloco] ||= []).push(k));
  $("reg").innerHTML = `<div class="rg rl"><h6>&nbsp;</h6><div class="lbl"><code>&nbsp;</code><span class="no">direto</span><span class="ok">PRD2Spec</span></div></div>` +
    Object.entries(grupos).map(([g, ks]) => `<div class="rg"><h6>${esc(ru.blocos[g])}</h6><div class="cols">${ks.map((k) => {
      const it = ru.itens[k];
      return `<button class="cl ${it.pipeline === it.baseline ? "igual" : ""}" data-k="${k}"><code>${it.cod}</code>
        <span class="q" style="${cor(it.baseline, it.juizes, "--no")}">${it.baseline}</span>
        <span class="q" style="${cor(it.pipeline, it.juizes, "--ok")}">${it.pipeline}</span></button>`;
    }).join("")}</div></div>`).join("");
  const mostra = (b) => {
    const it = ru.itens[Number(b.dataset.k)];
    $("reg").querySelectorAll(".cl.on").forEach((x) => x.classList.remove("on"));
    b.classList.add("on");
    const nota = it.pipeline === it.baseline ? "empate" : it.pipeline > it.baseline ? "PRD2Spec à frente" : "pedido direto à frente";
    $("leitor").innerHTML = `<code>${it.cod}</code><p>${esc(it.texto)}</p><span class="vs"><b class="no">${it.baseline}</b> × <b class="ok">${it.pipeline}</b> de ${it.juizes}<br><span style="color:var(--muted)">${nota}</span></span>`;
  };
  $("reg").querySelectorAll(".cl").forEach((b) => { b.addEventListener("mouseenter", () => mostra(b)); b.addEventListener("focus", () => mostra(b)); b.addEventListener("click", () => mostra(b)); });
  mostra($("reg").querySelector(".cl:not(.igual)") || $("reg").querySelector(".cl"));
}

iniciar();
})();
