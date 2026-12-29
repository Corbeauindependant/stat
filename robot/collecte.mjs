// Cœur du robot : interroge l'API officielle YouTube et met à jour les relevés.
// Aucun accès disque ici, pour pouvoir tourner aussi bien sur GitHub que dans la démo du site.

const API = "https://www.googleapis.com/youtube/v3/";
const H = 3600e3, J = 24 * H;
export const GARDE = 29 * J;      // l'API interdit de garder ces données plus de 30 jours
const OUBLI = 7 * J;              // une vidéo sortie des classements est encore suivie 7 jours
const MAX_VIDEOS = 4000;

const CHAMPS_VIDEO = "nextPageToken,items(id,snippet(title,channelId,channelTitle,categoryId,publishedAt),statistics(viewCount,likeCount,commentCount),contentDetails(duration))";

export function duree(iso) {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(iso || "");
  return m ? (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0) : 0;
}

// Valeur estimée à l'instant t entre deux relevés ; null si t est hors de l'historique.
export function valeur(hist, t, i = 1) {
  if (!hist.length || t < hist[0][0] || t > hist[hist.length - 1][0]) return null;
  for (let k = hist.length - 1; k >= 0; k--) {
    const a = hist[k];
    if (a[0] <= t) {
      const b = hist[k + 1];
      return b && t > a[0] ? a[i] + (b[i] - a[i]) * (t - a[0]) / (b[0] - a[0]) : a[i];
    }
  }
  return null;
}

// Tous les relevés des 3 derniers jours, puis un seul par jour, puis plus rien après 29 jours.
export function elaguer(hist, maintenant) {
  const jours = new Set();
  return hist.filter(p => maintenant - p[0] <= GARDE).reverse().filter(p => {
    if (maintenant - p[0] <= 3 * J) return true;
    const j = Math.floor(p[0] / J);
    return !jours.has(j) && jours.add(j);
  }).reverse();
}

const ecart = (hist, de, a, i) => {
  const x = valeur(hist, de, i), y = valeur(hist, a, i);
  return x === null || y === null ? null : Math.round(y - x);
};

async function parLots(liste, taille, f) {
  const res = [];
  for (let i = 0; i < liste.length; i += taille) res.push(...await Promise.all(liste.slice(i, i + taille).map(f)));
  return res;
}
const morceaux = (l, n) => Array.from({ length: Math.ceil(l.length / n) }, (_, i) => l.slice(i * n, i * n + n));

export async function collecter({ cle, reglages, etat, maintenant = Date.now(), fetch = globalThis.fetch, dire = () => {} }) {
  let appels = 0;
  async function api(chemin, params) {
    const url = API + chemin + "?" + new URLSearchParams(params);
    for (let essai = 0; ; essai++) {
      appels++;
      let r = null, corps = null;
      try {
        // La clé passe dans l'en-tête : elle n'apparaît jamais dans une adresse ni dans les journaux.
        r = await fetch(url, { headers: { "X-goog-api-key": cle } });
        corps = await r.json();
      } catch { corps = null; }
      if (r && r.ok && corps) return corps;
      const statut = r ? r.status : 0;
      if ((statut === 0 || statut >= 500) && essai < 2) { await new Promise(f => setTimeout(f, 1000 * (essai + 1))); continue; }
      const e = new Error(`${chemin} : ${corps?.error?.message || "réponse illisible"} (${statut})`);
      e.statut = statut;
      e.raison = corps?.error?.errors?.[0]?.reason;
      throw e;
    }
  }

  const anciensV = new Map((etat?.videos?.videos || []).map(v => [v.id, v]));
  const anciensC = new Map((etat?.chaines?.chaines || []).map(c => [c.id, c]));
  const histo = etat?.histo || {};
  const pays = reglages.pays, codes = Object.keys(pays);

  // 1. Catégories
  const rc = await api("videoCategories", { part: "snippet", regionCode: codes[0], hl: "fr_FR" });
  const cats = Object.fromEntries(rc.items.filter(c => c.snippet.assignable).map(c => [c.id, c.snippet.title]));

  const recus = new Map(), rangs = new Map(), vus = new Set(), themes = new Map();
  const prendre = items => { for (const v of items || []) recus.set(v.id, v); };

  // 2. Vidéos populaires, par pays puis par pays et catégorie
  const paysLus = new Set();
  await parLots(codes, 4, async code => {
    let page, rang = 0;
    try {
      for (let n = 0; n < 4; n++) {
        const r = await api("videos", { part: "snippet,statistics,contentDetails", chart: "mostPopular", regionCode: code, maxResults: 50, fields: CHAMPS_VIDEO, ...(page && { pageToken: page }) });
        prendre(r.items);
        paysLus.add(code);
        for (const v of r.items || []) {
          rang++;
          vus.add(v.id);
          if (!rangs.has(v.id)) rangs.set(v.id, {});
          rangs.get(v.id)[code] ??= rang;
        }
        if (!(page = r.nextPageToken)) break;
      }
    } catch (e) { dire(`Tendances ${code} : ${e.message}`); }
  });
  if (!paysLus.size) throw new Error("Aucune tendance lisible : les anciens relevés sont gardés.");
  await parLots(codes.flatMap(p => Object.keys(cats).map(c => [p, c])), 6, async ([code, cat]) => {
    try {
      const r = await api("videos", { part: "snippet,statistics,contentDetails", chart: "mostPopular", regionCode: code, videoCategoryId: cat, maxResults: 50, fields: CHAMPS_VIDEO });
      prendre(r.items);
      for (const v of r.items || []) vus.add(v.id);
    } catch (e) {
      // Beaucoup de catégories n'ont pas de classement : YouTube répond alors 400 ou 404.
      if (![400, 404].includes(e.statut)) dire(`Tendances ${code}/${cat} : ${e.message}`);
    }
  });

  // 3. Recherches : les plus vues de la semaine (100 recherches gratuites par jour)
  const depuis = new Date(maintenant - 7 * J).toISOString().slice(0, 19) + "Z";
  const langue = Math.floor(maintenant / (6 * H)) % 2 ? "en" : "fr";
  const recherches = [
    ...(reglages.themes || []).slice(0, 10).map(q => ({ theme: q, params: { q, relevanceLanguage: "fr" } })),
    ...Object.keys(cats).map(c => ({ params: { videoCategoryId: c, relevanceLanguage: langue } })),
  ];
  for (const { theme, params } of recherches) {
    try {
      const r = await api("search", { part: "id", type: "video", order: "viewCount", publishedAfter: depuis, maxResults: 50, fields: "items(id(videoId))", ...params });
      for (const i of r.items || []) {
        const id = i.id?.videoId;
        if (!id) continue;
        vus.add(id);
        if (theme) themes.set(id, [...(themes.get(id) || []), theme]);
      }
    } catch (e) {
      dire(`Recherche : ${e.message}`);
      if (e.statut === 403 || e.statut === 429) break;
    }
  }

  // 4. Chaînes choisies dans reglages.json
  const suivies = new Map();
  let moi = null;
  const demandees = [...new Set([reglages.maChaine, ...(reglages.chaines || [])].map(x => (x || "").trim()).filter(Boolean))];
  for (const nom of demandees) {
    try {
      const params = /^UC[\w-]{22}$/.test(nom) ? { id: nom } : { forHandle: nom };
      const c = (await api("channels", { part: "contentDetails", ...params })).items?.[0];
      if (!c) { dire(`Chaîne introuvable : ${nom}`); continue; }
      const amoi = nom === (reglages.maChaine || "").trim();
      if (amoi) moi = c.id;
      suivies.set(c.id, true);
      let page;
      for (let n = 0; n < (amoi ? 6 : 1); n++) {
        const r = await api("playlistItems", { part: "contentDetails", playlistId: c.contentDetails.relatedPlaylists.uploads, maxResults: 50, ...(page && { pageToken: page }) });
        for (const i of r.items || []) vus.add(i.contentDetails.videoId);
        if (!(page = r.nextPageToken)) break;
      }
    } catch (e) { dire(`Chaîne ${nom} : ${e.message}`); }
  }

  // 5. Mise à jour de tout ce qui est suivi
  const aLire = [...new Set([...vus, ...[...anciensV.values()].filter(v => maintenant - v.vu <= OUBLI).map(v => v.id)])].filter(id => !recus.has(id));
  const illisibles = new Set();
  await parLots(morceaux(aLire, 50), 6, async ids => {
    try {
      prendre((await api("videos", { part: "snippet,statistics,contentDetails", id: ids.join(","), fields: CHAMPS_VIDEO })).items);
    } catch (e) { ids.forEach(id => illisibles.add(id)); dire(`Vidéos : ${e.message}`); }
  });

  const nb = x => x === undefined ? null : +x;
  let videos = [];
  for (const [id, r] of recus) {
    const v = nb(r.statistics?.viewCount);
    if (v === null) continue;
    const s = r.snippet, avant = anciensV.get(id), pub = Date.parse(s.publishedAt);
    const h = elaguer([...(histo[id] || []).filter(p => p[0] < maintenant), [maintenant, v]], maintenant);
    histo[id] = h;
    const age = maintenant - pub;
    const o = {
      id, t: s.title, c: s.channelId, cn: s.channelTitle, cat: s.categoryId, p: pub, d: duree(r.contentDetails?.duration),
      v, l: nb(r.statistics.likeCount), k: nb(r.statistics.commentCount),
      vu: vus.has(id) ? maintenant : avant?.vu ?? maintenant,
      g: age <= J ? v : ecart(h, maintenant - J, maintenant, 1),
      a: age <= 2 * J ? null : ecart(h, maintenant - 2 * J, maintenant - J, 1),
    };
    const rg = {};
    for (const code of codes) {
      // Un pays illisible cette fois garde son ancien rang.
      if (!paysLus.has(code)) { if (avant?.r?.[code]) rg[code] = avant.r[code]; continue; }
      const n = rangs.get(id)?.[code];
      if (n) rg[code] = [n, avant?.r?.[code]?.[0] ?? null];
    }
    if (Object.keys(rg).length) o.r = rg;
    const th = [...new Set([...(themes.get(id) || []), ...(avant?.th || [])])].filter(x => (reglages.themes || []).includes(x));
    if (th.length) o.th = th;
    videos.push(o);
  }
  for (const id of illisibles) {
    const a = anciensV.get(id), der = histo[id]?.at(-1)?.[0];
    if (a && der && maintenant - der <= GARDE) videos.push(a);
  }
  videos.sort((a, b) => (suivies.has(b.c) - suivies.has(a.c)) || b.vu - a.vu || b.v - a.v);
  videos = videos.slice(0, MAX_VIDEOS);
  const gardees = new Set(videos.map(v => v.id));
  for (const id of Object.keys(histo)) if (!gardees.has(id)) delete histo[id];

  // 6. Chaînes de toutes ces vidéos
  const ids = [...new Set([...suivies.keys(), ...videos.map(v => v.c)])], chaines = [];
  await parLots(morceaux(ids, 50), 6, async lot => {
    try {
      const r = await api("channels", { part: "snippet,statistics", id: lot.join(","), maxResults: 50, fields: "items(id,snippet(title,customUrl),statistics(viewCount,subscriberCount,hiddenSubscriberCount,videoCount))" });
      for (const c of r.items || []) {
        const st = c.statistics, abo = st.hiddenSubscriberCount ? null : nb(st.subscriberCount), vues = nb(st.viewCount) || 0;
        const h = elaguer([...(anciensC.get(c.id)?.h || []).filter(p => p[0] < maintenant), [maintenant, vues, abo ?? 0]], maintenant)
          // Un relevé par jour suffit pour une chaîne.
          .filter((p, i, t) => i === t.length - 1 || Math.floor(p[0] / J) !== Math.floor(t[i + 1][0] / J));
        chaines.push({
          id: c.id, n: c.snippet.title, u: c.snippet.customUrl || null, s: abo, v: vues, nb: nb(st.videoCount),
          gv: ecart(h, maintenant - 7 * J, maintenant, 1), gs: abo === null ? null : ecart(h, maintenant - 7 * J, maintenant, 2),
          ...(suivies.has(c.id) && { suivie: 1 }), h,
        });
      }
    } catch (e) {
      dire(`Chaînes : ${e.message}`);
      for (const id of lot) { const a = anciensC.get(id); if (a && maintenant - a.h.at(-1)[0] <= GARDE) chaines.push(a); }
    }
  });

  dire(`${videos.length} vidéos, ${chaines.length} chaînes, ${appels} appels à l'API.`);
  return { videos: { maj: maintenant, pays, cats, moi, videos }, histo, chaines: { maj: maintenant, chaines } };
}
