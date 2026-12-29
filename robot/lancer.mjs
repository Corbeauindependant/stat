// Lancé par GitHub Actions : lit les anciens relevés dans donnees/, collecte, puis réécrit donnees/.
import { readFile, writeFile } from "node:fs/promises";
import { collecter } from "./collecte.mjs";

const cle = (process.env.YOUTUBE_API_KEY || "").trim();
if (!cle) {
  console.log("::error::Il manque la clé YouTube. Ajoute le secret YOUTUBE_API_KEY (voir LISEZ-MOI.md, étape 3).");
  process.exit(1);
}
const lire = async nom => {
  try { return JSON.parse(await readFile(`donnees/${nom}.json`, "utf8")); }
  catch (e) { if (e.code === "ENOENT") return null; throw e; }
};
try {
  const reglages = JSON.parse(await readFile("reglages.json", "utf8"));
  const etat = { videos: await lire("videos"), histo: await lire("histo"), chaines: await lire("chaines") };
  const res = await collecter({ cle, reglages, etat, dire: m => console.log(m) });
  for (const [nom, contenu] of Object.entries(res)) await writeFile(`donnees/${nom}.json`, JSON.stringify(contenu));
} catch (e) {
  console.log(`::error::${e.message}`);
  process.exit(1);
}
