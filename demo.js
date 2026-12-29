// Données inventées pour voir le site avant d'avoir une clé : ouvre le site avec ?demo.
// Une fausse API répond au vrai robot, relevé après relevé, sur 12 jours simulés.
import { collecter } from "./robot/collecte.mjs";

const J = 864e5, H = 36e5;
const CATS = { 10: "Musique", 17: "Sport", 20: "Jeux vidéo", 24: "Divertissement", 26: "Vie pratique", 27: "Éducation", 28: "Science et technologie" };

export async function demo(reglagesReels) {
  let graine = 7;
  const hasard = () => (graine = graine * 16807 % 2147483647) / 2147483647;
  const fin = Date.now(), codesCat = Object.keys(CATS);
  const chaines = Array.from({ length: 60 }, (_, i) => ({ id: "UC" + String(i).padStart(22, "0"), n: `Chaîne exemple ${i + 1}`, abo: Math.round(10 ** (3.5 + hasard() * 3.5)) }));
  const videos = Array.from({ length: 420 }, (_, i) => {
    const c = i < 40 ? chaines[0] : chaines[1 + Math.floor(hasard() * 59)];
    return { id: "demo" + String(i).padStart(7, "0"), t: `Vidéo exemple ${i + 1}`, c, cat: codesCat[Math.floor(hasard() * codesCat.length)],
      pub: fin - (i < 40 ? i * 2.3 + 0.4 : hasard() * 20 + 0.2) * J, d: hasard() < .35 ? 20 + Math.floor(hasard() * 150) : 240 + Math.floor(hasard() * 2400),
      max: 10 ** (4 + hasard() * 3), pente: .6 + hasard() * 5, relance: hasard() < .3 ? hasard() * 9 : null };
  });
  let t;
  const vues = v => {
    const age = (t - v.pub) / J;
    if (age <= 0) return 0;
    let x = v.max * (1 - Math.exp(-age / v.pente));
    if (v.relance !== null) x += v.max * .8 / (1 + Math.exp(-(t - (fin - v.relance * J)) / (J * .5)));
    return Math.round(x);
  };
  const item = v => ({ id: v.id, snippet: { title: v.t, channelId: v.c.id, channelTitle: v.c.n, categoryId: v.cat, publishedAt: new Date(v.pub).toISOString() },
    statistics: { viewCount: String(vues(v)), likeCount: String(Math.round(vues(v) * (.02 + v.pente / 100))), commentCount: String(Math.round(vues(v) * .002)) },
    contentDetails: { duration: `PT${Math.floor(v.d / 60)}M${v.d % 60}S` } });
  const ok = items => ({ ok: true, status: 200, json: async () => ({ items }) });
  const fausse = async url => {
    const u = new URL(url), p = u.searchParams, la = videos.filter(v => v.pub < t);
    switch (u.pathname.split("/").pop()) {
      case "videoCategories": return ok(Object.entries(CATS).map(([id, title]) => ({ id, snippet: { title, assignable: true } })));
      case "videos": {
        if (p.get("id")) { const s = new Set(p.get("id").split(",")); return ok(la.filter(v => s.has(v.id)).map(item)); }
        if (p.get("videoCategoryId")) return { ok: false, status: 404, json: async () => ({ error: { message: "The requested video chart is not supported or is not available." } }) };
        const k = p.get("regionCode").charCodeAt(0) + p.get("regionCode").charCodeAt(1);
        return ok(la.filter(v => t - v.pub < 9 * J && (+v.id.slice(4) * k) % 3).sort((a, b) => vues(b) / (t - b.pub + J) - vues(a) / (t - a.pub + J)).slice(0, 50).map(item));
      }
      case "search": return ok(la.filter(v => v.cat === p.get("videoCategoryId") && t - v.pub < 7 * J).map(v => ({ id: { videoId: v.id } })));
      case "playlistItems": return ok(la.filter(v => v.c === chaines[0]).map(v => ({ contentDetails: { videoId: v.id } })));
      case "channels": {
        const s = new Set((p.get("id") || chaines[0].id).split(","));
        return ok(chaines.filter(c => s.has(c.id)).map(c => { const tot = c.abo * 80 + la.filter(v => v.c === c).reduce((n, v) => n + vues(v), 0);
          return { id: c.id, snippet: { title: c.n }, contentDetails: { relatedPlaylists: { uploads: "UU" } }, statistics: { viewCount: String(tot), subscriberCount: String(Math.round(c.abo + tot * .001)), videoCount: "120" } }; }));
      }
    }
  };
  let etat = null;
  const reglages = { ...reglagesReels, maChaine: chaines[0].id, chaines: [], themes: [] };
  for (t = fin - 12 * J; t <= fin; t += 12 * H) etat = await collecter({ cle: "demo", reglages, etat, maintenant: t, fetch: fausse });
  return etat;
}
