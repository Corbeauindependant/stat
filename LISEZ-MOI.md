# Mettre Corbeau stats en ligne (gratuit)

## 1. Créer le dépôt
1. Sur github.com, crée un dépôt **public**, par exemple `corbeau-stats`, avec la branche `main`.
2. Choisis « uploading an existing file » et glisse **tout le contenu** du dossier `corbeau-stats`, y compris `.github` et `.nojekyll`. Valide avec « Commit changes ».
3. Vérifie que `.github/workflows/collecte.yml` apparaît bien dans le dépôt. Sinon : « Add file », « Create new file », tape ce chemin comme nom et colle le contenu du fichier.

## 2. Activer le site
Settings, puis Pages. Source : « Deploy from a branch ». Branche : `main`, dossier `/ (root)`. Enregistre.
L'adresse sera `https://tonpseudo.github.io/corbeau-stats/`. Ajoute `?demo` à la fin pour voir le site avec des données inventées.

## 3. Ajouter ta clé YouTube
1. Va sur console.cloud.google.com et crée un projet.
2. Cherche « YouTube Data API v3 » et clique sur « Activer ».
3. Dans « Identifiants », crée une **clé API**. Dans ses restrictions d'API, limite-la à « YouTube Data API v3 ».
4. Dans ton dépôt GitHub : Settings, « Secrets and variables », Actions, « New repository secret ». Nom : `YOUTUBE_API_KEY`. Valeur : ta clé.

Ne mets jamais la clé dans un fichier du dépôt : tout le monde pourrait la lire.

## 4. Lancer la collecte
Onglet Actions, « Collecte YouTube », « Run workflow ». Ensuite, elle tourne seule toutes les 6 heures.
- Tout de suite : classements, vues, j'aime, vues par heure.
- Après 24 h : vues gagnées en 24 h.
- Après 48 h : hausses et baisses.
- Après 7 jours : progression des chaînes.

Si la collecte échoue, clique dessus dans Actions : le message explique pourquoi. GitHub peut mettre en pause les tâches programmées d'un dépôt resté longtemps sans activité ; un bouton permet alors de les réactiver.

# Régler le site
Tout est dans `reglages.json`. Garde les guillemets.
- `maChaine` : ta chaîne, par exemple `"@tonpseudo"`. Remplit la page « Ma chaîne ».
- `chaines` : des chaînes à surveiller, par exemple `["@chaine1", "@chaine2"]`.
- `themes` : des sujets à surveiller, 10 au maximum, par exemple `["histoire", "faits divers"]`.
- `pays` : les pays dont on suit les tendances.
- `contact` : une adresse affichée sur la page Méthode. Elle sera publique.

# Règles de YouTube à connaître
- Les relevés ne peuvent pas être gardés plus de 30 jours. Le robot les efface après 29 jours.
- YouTube interdit de mélanger les chiffres de chaînes différentes en un total ou une moyenne. Le site compare donc des vidéos et des chaînes une par une ; les moyennes par jour ou par durée n'existent que pour ta propre chaîne.
- YouTube encadre aussi les mesures calculées à partir de ses données (vues en 24 h, évolution). Elles sont signalées comme telles sur la page Méthode. Lis les règles avant d'en faire un service commercial : https://developers.google.com/youtube/terms/developer-policies
