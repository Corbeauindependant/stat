const $ = s => document.querySelector(s);
const DEMO = new URLSearchParams(location.search).has("demo");
const J = 864e5, H = 36e5;

// Texte venu de YouTube : toujours échappé avant affichage.
const e = x => String(x ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const court = new Intl.NumberFormat("fr-FR", { notation: "compact", maximumFractionDigits: 1 });
const long = new Intl.NumberFormat("fr-FR");
const n = x => x == null ? "–" : court.format(x);
const plus = x => x == null ? "–" : (x > 0 ? "+" : x < 0 ? "−" : "") + court.format(Math.abs(x));
const pct = x => x == null ? "–" : x > 9.99 ? `×${court.format(x + 1)}` : (x > 0 ? "+" : x < 0 ? "−" : "") + Math.round(Math.abs(x) * 100) + " %";
const jour = t => new Date(t).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
const heure = t => new Date(t).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const temps = d => !d ? "Direct" : (d >= 3600 ? Math.floor(d / 3600) + ":" + String(Math.floor(d / 60) % 60).padStart(2, "0") : Math.floor(d / 60)) + ":" + String(d % 60).padStart(2, "0");
const mediane = l => { const s = [...l].sort((a, b) => a - b), m = s.length >> 1; return s.length ? s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 : null; };

let D, C, histo, reglages, base;

async function json(url) {
  const r = await fetch(url);
  if (!r.ok) throw Object.assign(new Error(url), { statut: r.status });
  return r.json();
}
function adresse() {
  const m = /^([^.]+)\.github\.io$/.exec(location.hostname);
  if (!m) return "donnees/";
  const dossier = location.pathname.split("/")[1];
  const depot = dossier && !dossier.includes(".html") ? dossier : location.hostname;
  return `https://raw.githubusercontent.com/${m[1]}/${depot}/donnees/`;
}

// --- Mesures calculées par le site (et non fournies par YouTube) ---
const evo = v => v.g != null && v.a >= 1000 ? v.g / v.a - 1 : null;
const MESURES = {
  g: ["Vues gagnées en 24 h", v => v.g, plus],
  v: ["Vues totales", v => v.v, n],
  vph: ["Vues par heure depuis la sortie", v => v.v / Math.max(1, (D.maj - v.p) / H), n],
  evo: ["Évolution du rythme", evo, pct],
  l: ["J'aime", v => v.l, n],
  tl: ["J'aime pour 100 vues", v => v.l != null && v.v >= 1000 ? v.l / v.v * 100 : null, x => x == null ? "–" : x.toLocaleString("fr-FR", { maximumFractionDigits: 1 })],
  k: ["Commentaires", v => v.k, n],
  p: ["Date de sortie", v => v.p, jour],
};
const trier = (l, f, sens = -1) => l.map(x => [f(x), x]).filter(x => x[0] != null).sort((a, b) => sens * (a[0] - b[0])).map(x => x[1]);

// --- Éléments ---
const fleche = x => x == null || !x ? "" : `<svg class="fl ${x > 0 ? "up" : "bas"}" viewBox="0 0 12 12" aria-hidden="true"><path d="${x > 0 ? "M6 1l5 9H1z" : "M6 11L1 2h10z"}"/></svg>`;
const evol = v => { const x = evo(v); return x == null ? "" : `<span class="evo">${fleche(x)}${pct(x)}</span>`; };
const vignette = v => `<span class="vign">${DEMO ? "" : `<img src="https://i.ytimg.com/vi/${encodeURIComponent(v.id)}/mqdefault.jpg" alt="" loading="lazy" width="320" height="180">`}<small>${temps(v.d)}</small></span>`;
const barres = (l, val, aff) => {
  const max = Math.max(...l.map(x => Math.abs(val(x))), 1e-9);
  return `<ul class="barres">${l.map(v => `<li><button class="lien" data-v="${e(v.id)}">${e(v.t)}</button><b>${aff(v)}</b><i style="width:${Math.max(2, Math.abs(val(v)) / max * 100)}%"></i></li>`).join("")}</ul>`;
};
const barresNom = l => {
  const max = Math.max(...l.map(x => x[1] || 0), 1);
  return `<ul class="barres">${l.map(([nom, x, nb]) => `<li><span>${e(nom)} <small>${nb} vidéo${nb > 1 ? "s" : ""}</small></span><b>${n(x)}</b><i style="width:${x ? Math.max(2, x / max * 100) : 0}%"></i></li>`).join("")}</ul>`;
};
const rangee = (v, valeur) => `<li><button class="rang" data-v="${e(v.id)}">${vignette(v)}<span class="corps"><strong>${e(v.t)}</strong><small>${e(v.cn)}</small></span><span class="val">${valeur}</span></button></li>`;
const vide = m => `<p class="mut">${m}</p>`;
const choixOptions = (o, sel) => Object.entries(o).map(([k, t]) => `<option value="${e(k)}"${k === sel ? " selected" : ""}>${e(t)}</option>`).join("");
const triPar = (a, b) => a[1].localeCompare(b[1], "fr");
const catsPresentes = () => { const s = new Set(D.videos.map(v => v.cat)); return Object.fromEntries(Object.entries(D.cats).filter(c => s.has(c[0])).sort(triPar).map(([k, t]) => ["c" + k, t])); };

// --- Courbe avec repère au survol ---
function courbe(el, pts, unite = "vues") {
  if (!pts || pts.length < 2) { el.innerHTML = vide("La courbe apparaît à partir du deuxième relevé."); return; }
  const L = el.clientWidth || 600, HT = el.clientHeight || 240, g = 56, d = 14, h = 12, b = 28;
  const x0 = pts[0][0], x1 = pts.at(-1)[0], ys = pts.map(p => p[1]);
  let bas = Math.min(...ys), haut = Math.max(...ys);
  if (haut === bas) { haut += 1; bas = Math.max(0, bas - 1); }
  const pas0 = (haut - bas) / 3, p10 = 10 ** Math.floor(Math.log10(pas0)), pas = [1, 2, 2.5, 5, 10].map(k => k * p10).find(k => k >= pas0);
  bas = Math.floor(bas / pas) * pas; haut = Math.ceil(haut / pas) * pas;
  const X = t => g + (t - x0) / (x1 - x0) * (L - g - d), Y = v => h + (haut - v) / (haut - bas) * (HT - h - b);
  const fmt = new Intl.NumberFormat("fr-FR", { notation: "compact", maximumSignificantDigits: 4 });
  let grille = "";
  for (let v = bas; v <= haut + pas / 2; v += pas) grille += `<path class="gr" d="M${g} ${Y(v)}H${L - d}"/><text x="${g - 8}" y="${Y(v) + 4}" text-anchor="end">${fmt.format(v)}</text>`;
  const nx = Math.max(2, Math.min(6, Math.floor(L / 130)));
  const etiq = x1 - x0 < 2 * J ? t => new Date(t).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : jour;
  for (let i = 0; i < nx; i++) { const t = x0 + (x1 - x0) * i / (nx - 1); grille += `<text x="${X(t)}" y="${HT - 6}" text-anchor="${i === 0 ? "start" : i === nx - 1 ? "end" : "middle"}">${etiq(t)}</text>`; }
  const ligne = pts.map((p, i) => `${i ? "L" : "M"}${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join("");
  el.innerHTML = `<svg viewBox="0 0 ${L} ${HT}" width="${L}" height="${HT}" role="img" aria-label="De ${long.format(ys[0])} à ${long.format(ys.at(-1))} ${unite}, du ${jour(x0)} au ${jour(x1)}">${grille}<path class="aire" d="${ligne}L${X(x1)} ${Y(bas)}L${X(x0)} ${Y(bas)}Z"/><path class="tr" d="${ligne}"/><g class="rep" hidden><path class="fil" d="M0 ${h}V${HT - b}"/><circle r="5"/></g></svg><div class="bulle" hidden></div>`;
  const rep = el.querySelector(".rep"), bulle = el.querySelector(".bulle"), svg = el.firstChild;
  rep.style.display = "none";
  svg.onpointermove = ev => {
    const x = ev.clientX - svg.getBoundingClientRect().left;
    const p = pts.reduce((a, q) => Math.abs(X(q[0]) - x) < Math.abs(X(a[0]) - x) ? q : a);
    rep.style.display = "";
    rep.querySelector("path").setAttribute("transform", `translate(${X(p[0])})`);
    rep.querySelector("circle").setAttribute("cx", X(p[0])); rep.querySelector("circle").setAttribute("cy", Y(p[1]));
    bulle.hidden = false;
    bulle.textContent = `${long.format(p[1])} ${unite}, ${heure(p[0])}`;
    bulle.style.left = Math.min(Math.max(0, X(p[0]) - bulle.offsetWidth / 2), L - bulle.offsetWidth) + "px";
  };
  svg.onpointerleave = () => { rep.style.display = "none"; bulle.hidden = true; };
}
const historique = () => histo ??= DEMO ? Promise.resolve(D.histo) : json(base + "histo.json").catch(() => { histo = null; return {}; });

// --- Pages ---
let une = 0, tracer = null;
const pages = {
  ""(p) {
    const mes = D.videos.some(v => v.g != null) ? "g" : "vph";
    const top = trier(D.videos, MESURES[mes][1]).slice(0, 10), mouv = D.videos.filter(v => evo(v) != null);
    const h = trier(mouv.filter(v => evo(v) > 0), evo).slice(0, 5), b = trier(mouv.filter(v => evo(v) < 0), evo, 1).slice(0, 5);
    p.innerHTML = `<h1>Les vidéos qui marchent le mieux</h1>
<div class="tableau"><section class="verre vedette" aria-live="polite"></section>
<div class="droite"><section class="verre"><h2>Plus fortes hausses</h2>${h.length ? barres(h, evo, v => fleche(1) + pct(evo(v))) : vide("Il faut 48 h de relevés pour comparer deux journées.")}</section>
<section class="verre"><h2>Plus fortes baisses</h2>${b.length ? barres(b, evo, v => fleche(-1) + pct(evo(v))) : vide("Il faut 48 h de relevés pour comparer deux journées.")}</section></div></div>
<div class="cartes">${top.slice(1).map((v, i) => `<button class="carte" data-v="${e(v.id)}">${vignette(v)}<span class="ligne"><b>${i + 2}</b><span class="sur">${e(D.cats[v.cat] || "")}</span></span><strong>${e(v.t)}</strong><span class="res">${e(v.cn)}</span><span class="res pied">${MESURES[mes][2](MESURES[mes][1](v))} ${mes === "g" ? "vues en 24 h" : "vues par heure"} ${evol(v)}</span></button>`).join("")}</div>`;
    const montrer = async () => {
      const v = top[une = (une + top.length) % top.length], el = $(".vedette");
      el.innerHTML = `<div class="tetev">${vignette(v)}<div><span class="ligne"><b>${une + 1}</b><span class="sur">${e(D.cats[v.cat] || "")}, ${e(v.cn)}</span></span><h2>${e(v.t)}</h2></div></div>
<dl class="chiffres"><div><dt>${mes === "g" ? "Vues en 24 h" : "Vues par heure"}</dt><dd>${MESURES[mes][2](MESURES[mes][1](v))} ${evol(v)}</dd></div><div><dt>Vues totales</dt><dd>${n(v.v)}</dd></div><div><dt>J'aime</dt><dd>${n(v.l)}</dd></div></dl>
<div class="courbe"></div><div class="actions"><button class="bouton" data-v="${e(v.id)}">Voir la fiche</button><button type="button" id="avant" aria-label="Vidéo précédente"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button><button type="button" id="apres" aria-label="Vidéo suivante"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button></div>`;
      const aller = (pas, id) => async () => { une += pas; await montrer(); $(id)?.focus(); };
      $("#avant").onclick = aller(-1, "#avant"); $("#apres").onclick = aller(1, "#apres");
      const zone = el.querySelector(".courbe"), hist = (await historique())[v.id];
      tracer = () => zone.isConnected && courbe(zone, hist);
      tracer();
    };
    if (top.length) montrer(); else p.innerHTML = `<h1>Aucune vidéo relevée</h1>`;
  },

  mouvements(p) {
    p.innerHTML = `<h1>Hausses et baisses</h1><p class="intro">Le rythme compare les vues gagnées ces dernières 24 h à celles des 24 h d'avant. Une baisse veut dire que la vidéo ralentit.</p>
<div class="filtres"><label>Catégorie<select id="f-cat"><option value="">Toutes</option>${choixOptions(catsPresentes())}</select></label><label>Durée<select id="f-dur">${choixOptions(DUREES)}</select></label></div><div class="duo" id="duo"></div>`;
    const maj = () => {
      const l = D.videos.filter(v => evo(v) != null && passe(v, { cat: $("#f-cat").value, dur: $("#f-dur").value }));
      const bloc = (titre, liste) => `<section class="verre"><h2>${titre}</h2>${liste.length ? `<ol class="rangs">${liste.map(v => rangee(v, `<b>${fleche(evo(v))}${pct(evo(v))}</b><small>${plus(v.g)} vues en 24 h</small>`)).join("")}</ol>` : vide("Rien pour l'instant. Il faut 48 h de relevés.")}</section>`;
      $("#duo").innerHTML = bloc("Accélèrent le plus", trier(l.filter(v => evo(v) > 0), evo).slice(0, 25)) + bloc("Ralentissent le plus", trier(l.filter(v => evo(v) < 0), evo, 1).slice(0, 25));
    };
    p.querySelectorAll("select").forEach(s => s.onchange = maj); maj();
  },

  classement(p) {
    const f = filtres;
    if (f.tri === "r" && !f.pays) f.tri = "g";
    if (f.tri === "g" && !D.videos.some(v => v.g != null)) f.tri = "vph";
    const themes = [...new Set(D.videos.flatMap(v => v.th || []))];
    p.innerHTML = `<h1>Classement des vidéos</h1>
<div class="filtres"><label>Trier par<select name="tri"></select></label><label>Tendances dans<select name="pays"><option value="">Tous les pays</option>${choixOptions(D.pays, f.pays)}</select></label><label>Catégorie<select name="cat"><option value="">Toutes</option>${choixOptions(catsPresentes(), f.cat)}</select></label><label>Durée<select name="dur">${choixOptions(DUREES, f.dur)}</select></label><label>Sortie<select name="age">${choixOptions(AGES, f.age)}</select></label>${themes.length ? `<label>Thème<select name="th"><option value="">Tous</option>${choixOptions(Object.fromEntries(themes.map(t => [t, t])), f.th)}</select></label>` : ""}</div>
<div class="choix" role="group" aria-label="Ordre"><button data-sens="-1">Le mieux d'abord</button><button data-sens="1">Le moins bien d'abord</button></div><div id="liste"></div>`;
    let max = 50;
    const maj = () => {
      p.querySelector("[name=tri]").innerHTML = choixOptions({ ...(f.pays && { r: "Rang dans les tendances" }), ...Object.fromEntries(Object.entries(MESURES).map(([k, m]) => [k, m[0]])) }, f.tri);
      p.querySelectorAll("[data-sens]").forEach(b => b.setAttribute("aria-pressed", +b.dataset.sens === f.sens));
      const rang = v => v.r?.[f.pays]?.[0] ?? null, tri = f.tri === "r" ? v => rang(v) && -rang(v) : MESURES[f.tri][1];
      const tout = trier(D.videos.filter(v => passe(v, f)), tri, f.sens);
      const extra = !["g", "v", "l", "r"].includes(f.tri) && MESURES[f.tri];
      $("#liste").innerHTML = `<p class="mut">${long.format(tout.length)} vidéo${tout.length > 1 ? "s" : ""}${f.q ? ` pour « ${e(f.q)} » <button class="lien" id="efface">Effacer la recherche</button>` : ""}</p>` + (tout.length ? `<div class="verre tab"><table><thead><tr><th>N°</th><th>Vidéo</th>${f.pays ? "<th class=num>Tendances</th>" : ""}${extra ? `<th class="num">${extra[0]}</th>` : ""}<th class="num">En 24 h</th><th class="num">Vues</th><th class="num large">J'aime</th></tr></thead><tbody>${tout.slice(0, max).map((v, i) => {
        const r = v.r?.[f.pays], dr = r && r[1] ? r[1] - r[0] : 0;
        return `<tr><td>${i + 1}</td><td><button class="rang" data-v="${e(v.id)}">${vignette(v)}<span class="corps"><strong>${e(v.t)}</strong><small>${e(v.cn)}</small></span></button></td>${f.pays ? `<td class="num">${r ? `${r[0]}<small>${dr ? fleche(dr) + Math.abs(dr) : r[1] ? "stable" : "entrée"}</small>` : "–"}</td>` : ""}${extra ? `<td class="num">${extra[2](extra[1](v))}</td>` : ""}<td class="num">${plus(v.g)}<small>${evol(v)}</small></td><td class="num">${n(v.v)}</td><td class="num large">${n(v.l)}</td></tr>`;
      }).join("")}</tbody></table></div>${tout.length > max ? `<button class="bouton suite" id="suite">Afficher 50 vidéos de plus</button>` : ""}` : `<section class="verre">${vide("Aucune vidéo ne correspond. Élargis les filtres, ou attends le prochain relevé si ce tri a besoin de 24 à 48 h de recul.")}</section>`);
      if ($("#suite")) $("#suite").onclick = () => { max += 50; maj(); };
      if ($("#efface")) $("#efface").onclick = () => { f.q = ""; $("#recherche").q.value = ""; maj(); };
    };
    p.querySelectorAll(".filtres select").forEach(s => s.onchange = () => { f[s.name] = s.value; if (f.tri === "r" && !f.pays) f.tri = "g"; max = 50; maj(); });
    p.querySelectorAll("[data-sens]").forEach(b => b.onclick = () => { f.sens = +b.dataset.sens; max = 50; maj(); });
    maj();
  },

  chaines(p) {
    const T = { gv: ["Vues gagnées en 7 jours", c => c.gv], gs: ["Abonnés gagnés en 7 jours", c => c.gs], s: ["Abonnés", c => c.s], v: ["Vues totales", c => c.v] };
    let tri = C.some(c => c.gv != null) ? "gv" : "s", sens = -1, max = 50, seules = false;
    const aSuivre = C.some(c => c.suivie);
    p.innerHTML = `<h1>Chaînes</h1><p class="intro">Les chaînes derrière les vidéos relevées. YouTube arrondit le nombre d'abonnés.</p><div class="filtres"><label>Trier par<select id="tri">${choixOptions(Object.fromEntries(Object.entries(T).map(([k, x]) => [k, x[0]])), tri)}</select></label>${aSuivre ? `<label>Afficher<select id="seules"><option value="">Toutes les chaînes</option><option value="1">Mes chaînes suivies</option></select></label>` : ""}</div><div class="choix" role="group" aria-label="Ordre"><button data-sens="-1">Le mieux d'abord</button><button data-sens="1">Le moins bien d'abord</button></div><div id="liste"></div>`;
    const maj = () => {
      p.querySelectorAll("[data-sens]").forEach(b => b.setAttribute("aria-pressed", +b.dataset.sens === sens));
      const l = trier(C.filter(c => !seules || c.suivie), T[tri][1], sens);
      $("#liste").innerHTML = l.length ? `<div class="verre tab"><table><thead><tr><th>N°</th><th>Chaîne</th><th class="num">Vues en 7 j</th><th class="num">Abonnés en 7 j</th><th class="num">Abonnés</th><th class="num large">Vues totales</th></tr></thead><tbody>${l.slice(0, max).map((c, i) => `<tr><td>${i + 1}</td><td><a class="nomc" href="https://www.youtube.com/channel/${encodeURIComponent(c.id)}" target="_blank" rel="noopener">${e(c.n)}</a></td><td class="num">${fleche(c.gv)}${plus(c.gv)}</td><td class="num">${fleche(c.gs)}${plus(c.gs)}</td><td class="num">${n(c.s)}</td><td class="num large">${n(c.v)}</td></tr>`).join("")}</tbody></table></div>${l.length > max ? `<button class="bouton suite" id="suite">Afficher 50 chaînes de plus</button>` : ""}` : `<section class="verre">${vide("Il faut 7 jours de relevés pour ce tri.")}</section>`;
      if ($("#suite")) $("#suite").onclick = () => { max += 50; maj(); };
    };
    $("#tri").onchange = ev => { tri = ev.target.value; max = 50; maj(); };
    if ($("#seules")) $("#seules").onchange = ev => { seules = !!ev.target.value; maj(); };
    p.querySelectorAll("[data-sens]").forEach(b => b.onclick = () => { sens = +b.dataset.sens; maj(); });
    maj();
  },

  "ma-chaine"(p) {
    const c = C.find(x => x.id === D.moi);
    if (!c) {
      p.innerHTML = `<h1>Ma chaîne</h1><section class="verre texte"><p>Ajoute ta chaîne pour voir tes meilleurs jours de publication, les durées qui marchent chez toi, et tes vidéos les plus fortes et les plus faibles.</p><p>Sur GitHub, ouvre <code>reglages.json</code>, écris ton identifiant dans <code>maChaine</code>, par exemple <code>"@tonpseudo"</code>, puis valide. La page se remplit au relevé suivant.</p></section>`;
      return;
    }
    // Moins de 3 jours : trop tôt pour comparer une vidéo aux autres.
    const mures = D.videos.filter(v => v.c === c.id && D.maj - v.p >= 3 * J), best = trier(mures, v => v.v);
    const groupe = (noms, f) => noms.map((nom, i) => { const l = mures.filter(v => f(v) === i).map(v => v.v); return [nom, mediane(l), l.length]; });
    const jours = groupe(["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"], v => (new Date(v.p).getDay() + 6) % 7);
    const durees = groupe(["Jusqu'à 1 min", "1 à 3 min", "3 à 10 min", "10 à 20 min", "Plus de 20 min"], v => v.d <= 60 ? 0 : v.d <= 180 ? 1 : v.d <= 600 ? 2 : v.d <= 1200 ? 3 : 4);
    const nbp = Math.min(5, Math.floor(best.length / 2));
    p.innerHTML = `<h1>${e(c.n)}</h1><section class="verre haute"><dl class="chiffres"><div><dt>Abonnés</dt><dd>${n(c.s)}</dd></div><div><dt>Vues totales</dt><dd>${n(c.v)}</dd></div><div><dt>Vues en 7 jours</dt><dd>${plus(c.gv)}</dd></div><div><dt>Vues habituelles par vidéo</dt><dd>${n(mediane(mures.map(v => v.v)))}</dd></div></dl><h2>Vues de la chaîne</h2><div class="courbe"></div></section>
<div class="duo"><section class="verre"><h2>Vues selon le jour de sortie</h2>${barresNom(jours)}</section><section class="verre"><h2>Vues selon la durée</h2>${barresNom(durees)}</section>
<section class="verre"><h2>Ce qui marche le mieux</h2><ol class="rangs">${best.slice(0, nbp).map(v => rangee(v, `<b>${n(v.v)}</b><small>vues</small>`)).join("")}</ol></section><section class="verre"><h2>Ce qui marche le moins bien</h2><ol class="rangs">${best.slice(best.length - nbp).reverse().map(v => rangee(v, `<b>${n(v.v)}</b><small>vues</small>`)).join("")}</ol></section></div>
<p class="mut">Les valeurs par jour et par durée sont des médianes, sur les ${mures.length} vidéos sorties depuis au moins 3 jours. Avec une ou deux vidéos, une barre ne prouve rien.</p>`;
    tracer = () => courbe($(".haute .courbe"), c.h); tracer();
  },

  methode(p) {
    p.innerHTML = `<h1>Méthode</h1><section class="verre texte">
<h2>D'où viennent les chiffres</h2><p>Les vues, les j'aime, les commentaires et les abonnés viennent de l'API officielle de YouTube (YouTube API Services). Un relevé est prévu toutes les 6 heures.</p>
<h2>Ce qui est couvert</h2><p>Aucun outil public ne donne accès à tout YouTube. Le site suit les classements des vidéos populaires de plusieurs pays, des recherches des vidéos les plus vues de la semaine par catégorie, et les chaînes ou thèmes choisis. Les classements populaires de YouTube portent surtout sur la musique, les films et le jeu vidéo.</p>
<h2>Ce qui est calculé ici</h2><p>Ces mesures sont calculées par ce site. Elles ne viennent pas de YouTube :</p><ul><li>les vues gagnées en 24 h ou en 7 jours, entre deux relevés ;</li><li>l'évolution du rythme, seulement si la vidéo a gagné au moins 1 000 vues la veille ;</li><li>les vues par heure depuis la sortie et les j'aime pour 100 vues ;</li><li>les médianes de la page « Ma chaîne ».</li></ul>
<p>YouTube ne signale pas les Shorts dans ces données. Le filtre « 3 min ou moins » s'en approche, mais contient aussi des vidéos classiques.</p>
<h2>Durée de conservation</h2><p>Les relevés sont effacés après 29 jours. Une vidéo supprimée de YouTube disparaît du site au relevé suivant.</p>
<h2>Confidentialité</h2><p>Ce site utilise les services de l'API YouTube. Il n'a ni compte, ni cookie, ni mesure d'audience, et ne collecte aucune donnée sur toi. Ton navigateur charge les pages et les relevés chez GitHub, et les miniatures chez YouTube : ces deux services voient donc ton adresse IP. En utilisant ce site, tu acceptes les <a href="https://www.youtube.com/t/terms">conditions d'utilisation de YouTube</a>. Voir aussi les <a href="https://policies.google.com/privacy">règles de confidentialité de Google</a>.</p>${reglages.contact ? `<p>Contact : ${e(reglages.contact)}</p>` : ""}</section>`;
  },
};
const DUREES = { "": "Toutes", c: "3 min ou moins", l: "Plus de 3 min" };
const AGES = { "": "Toutes les dates", 1: "Dernières 24 h", 3: "3 derniers jours", 7: "7 derniers jours" };
const filtres = { tri: "g", sens: -1, pays: "", cat: "", dur: "", age: "", th: "", q: "" };
const simple = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const passe = (v, f) => (!f.pays || v.r?.[f.pays]) && (!f.cat || "c" + v.cat === f.cat) && (!f.dur || (f.dur === "c" ? v.d > 0 && v.d <= 180 : v.d > 180)) && (!f.age || D.maj - v.p <= f.age * J) && (!f.th || v.th?.includes(f.th)) && (!f.q || simple(v.t + " " + v.cn).includes(simple(f.q)));

function afficher(deplacer) {
  const r = location.hash.replace(/^#\/?/, ""), page = pages[r] ? r : "";
  document.querySelectorAll("nav a").forEach(a => a.getAttribute("href") === "#/" + page ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  tracer = null;
  if (!D && page !== "methode") return installation();
  pages[page]($("#page"));
  document.title = $("#page h1").textContent + " | Corbeau stats";
  if (deplacer) { scrollTo(0, 0); $("#page").focus({ preventScroll: true }); }
}
function installation() {
  $("#page").innerHTML = `<h1>Pas encore de relevé</h1><section class="verre texte"><p>Le site est en ligne, mais le robot n'a encore rien publié. S'il vient d'être lancé, attends quelques minutes puis recharge la page.</p><p>Sinon, suis les étapes 3 et 4 de <code>LISEZ-MOI.md</code> : ajoute ta clé YouTube, puis lance la collecte.</p><p><a href="?demo">Voir le site avec des données inventées</a></p></section>`;
}

async function fiche(id) {
  const v = D.videos.find(x => x.id === id), d = $("#fiche");
  if (!v) return;
  const rangs = Object.entries(v.r || {}).sort((a, b) => a[1][0] - b[1][0]);
  d.innerHTML = `<div class="tetev">${vignette(v)}<div><span class="sur">${e(D.cats[v.cat] || "")}, ${e(v.cn)}</span><h2 id="fiche-titre">${e(v.t)}</h2></div></div>
<dl class="chiffres">${[["Vues", long.format(v.v)], ["Vues en 24 h", plus(v.g)], ["Les 24 h d'avant", plus(v.a)], ["Évolution du rythme", evol(v) || "–"], ["J'aime", n(v.l)], ["Commentaires", n(v.k)], ["Sortie", jour(v.p)], ["Durée", temps(v.d)]].map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join("")}</dl>
<h3>Vues relevées</h3><div class="courbe"></div>${rangs.length ? `<h3>Dans les tendances</h3><p>${rangs.map(([c, r]) => `${e(D.pays[c] || c)} n° ${r[0]}`).join(", ")}</p>` : ""}
<div class="actions">${DEMO ? "" : `<a class="bouton" href="https://www.youtube.com/watch?v=${encodeURIComponent(v.id)}" target="_blank" rel="noopener">Voir sur YouTube</a>`}<button class="ferme" type="button">Fermer</button></div>`;
  d.querySelector(".ferme").onclick = () => d.close();
  d.showModal();
  const h = (await historique())[id], zone = d.querySelector(".courbe");
  if (zone) courbe(zone, h);
}

document.addEventListener("click", ev => { const b = ev.target.closest("[data-v]"); if (b) fiche(b.dataset.v); });
$("#fiche").addEventListener("click", ev => { if (ev.target === ev.currentTarget) ev.currentTarget.close(); });
$("#recherche").onsubmit = ev => { ev.preventDefault(); if (!D) return; filtres.q = ev.target.q.value.trim(); if (location.hash === "#/classement") afficher(true); else location.hash = "#/classement"; };
addEventListener("hashchange", () => afficher(true));
let attente; addEventListener("resize", () => { clearTimeout(attente); attente = setTimeout(() => tracer?.(), 150); });

(async () => {
  reglages = await json("reglages.json").catch(() => ({ pays: {} }));
  base = adresse();
  const alerte = m => { $("#bandeau").innerHTML = m; $("#bandeau").hidden = false; };
  try {
    if (DEMO) {
      const r = await (await import("./demo.js")).demo(reglages);
      D = { ...r.videos, histo: r.histo }; C = r.chaines.chaines;
      alerte(`Démonstration : toutes ces vidéos et ces chiffres sont inventés. <a href="./">Voir les vrais relevés</a>`);
    } else {
      const [v, c] = await Promise.all([json(base + "videos.json"), json(base + "chaines.json")]);
      D = v; C = c.chaines;
      if (Date.now() - D.maj > J) alerte(`Le dernier relevé date du ${heure(D.maj)}. La collecte est peut-être arrêtée : regarde l'onglet Actions du dépôt GitHub.`);
    }
    $("#maj").textContent = `Relevé du ${heure(D.maj)}`;
    const h = trier(D.videos.filter(v => evo(v) > 0), evo).slice(0, 4);
    if (h.length) $("#cote-hausses").innerHTML = `<h2>En forte hausse</h2>${h.map(v => `<button class="lien" data-v="${e(v.id)}">${e(v.t)}<small>${fleche(1)}${pct(evo(v))}</small></button>`).join("")}`;
    else $("#cote-hausses").hidden = true;
  } catch (x) {
    D = null; $("#cote-hausses").hidden = true;
    if (x.statut !== 404) { console.error(x); alerte("Les relevés n'ont pas pu être chargés. Vérifie ta connexion, puis recharge la page."); }
  }
  afficher();
})();
