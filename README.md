# taxon-cron

Reconstruction de secours du portfolio Taxon Games. Ce repo ne contient aucun
code de jeu : uniquement de quoi relancer à la main la construction des 11 DLE.

| Quoi | Quand | Ce qu'il fait |
|---|---|---|
| `daily-rebuild.yml` | À la main seulement, un jour où le VPS est en panne | `POST` sur le deploy hook Cloudflare de chaque jeu : les pages du jour sont refaites |

**Plus rien n'est planifié ici depuis le 15 décembre 2026.** La reconstruction
quotidienne des 11 jeux est la sortie de 5 h (heure de Paris), lancée par le VPS,
à l'heure et avec ce qui attend sur `main`. GitHub lançait la sienne avec 2 à
21 heures de retard.

**La notification « série en danger » ne passe plus par ce repo.** Chaque jeu
l'envoie lui-même, depuis le cron horaire de son propre Worker Cloudflare
(`"5 * * * *"` dans son `wrangler.jsonc`) : OverwatchDLE depuis le 2 novembre
2026, SF6DLE depuis le 9, les 8 autres depuis le 10. Le Worker commun
`taxon-push`, qui appelait `/api/push-send` des jeux encore chez Vercel, et le
workflow manuel `push-hourly.yml` ont été supprimés le 16 novembre 2026 (code
dans l'historique git, avant ce commit).

## Pourquoi ce repo existe

GitHub facture **une minute entamée par job**, pas le temps réel. Un `curl` de
3 secondes coûte donc exactement le même prix qu'un build complet de 48 secondes.

Avant : chaque DLE avait ses propres `push-cron.yml` + `daily-rebuild.yml`, soit
**26 jobs par jour et par repo × 10 repos = 260 jobs/jour**, pour ne rien faire
d'autre que 10 requêtes HTTP par heure. Résultat mesuré du 1er au 14 août 2026 :
1775 minutes facturées sur les 2000 incluses, en 14 jours.

Après : **26 jobs par jour au total**. Même travail, ~780 min/mois. Puis 2 par
jour quand le push est passé chez Cloudflare, et plus aucun depuis que la sortie
de 5 h du VPS fait la reconstruction.

Ajouter un jeu au portfolio ne coûte donc plus rien en minutes Actions.

## Ajouter ou retirer un jeu

1. Éditer `sites.json` (`id`, `name`, `domain`).
2. Ajouter son deploy hook dans le secret `DEPLOY_HOOKS` (`poser-hook.bat`).

Un jeu présent dans `sites.json` mais absent de `DEPLOY_HOOKS` est **ignoré avec
un warning**, pas une erreur : on peut donc ajouter le site d'abord et le hook
ensuite. En revanche ce workflow ne le reconstruira pas tant que le hook manque.
La sortie de 5 h a sa propre liste de jeux et ses propres hooks, sur le VPS.

## Secrets à configurer

Un seul secret de repo, `DEPLOY_HOOKS` : un objet JSON dont les clés sont les `id`
de `sites.json`. L'ancien secret `CRON_SECRETS` n'est plus lu par aucun workflow
depuis la suppression de `push-hourly.yml` (16 novembre 2026).

### `DEPLOY_HOOKS`

Les URLs de deploy hook, une par jeu, toutes chez Cloudflare depuis le 10 novembre
2026 : Workers & Pages → le Worker du jeu → Settings → Builds → Deploy Hooks,
branche `prod` (et non plus `main`, depuis le 18 décembre 2026). `prod` est la
branche que chaque Worker construit ; seule la sortie de 5 h la fait avancer
jusqu'à `main`. Un hook reconstruit donc la version déjà en ligne, il ne sort pas
ce qui attend sur `main`.

```json
{
  "apexdle": "https://api.cloudflare.com/client/v4/workers/builds/deploy_hooks/...",
  "...": "..."
}
```

Ces URLs **sont** des credentials : qui les a peut déclencher un déploiement.
Le workflow les passe par `::add-mask::` avant tout `curl` pour qu'elles
n'apparaissent pas dans les logs en cas d'erreur.

### Le poser

`poser-hook.bat` (ou `node scripts/set-deploy-hook.mjs`) demande le jeu et
l'adresse, met à jour `deploy-hooks.local.json`, le contrôle avec
`scripts/check-secrets.mjs`, puis envoie tout le secret sur GitHub. L'adresse
reste dans la fenêtre, jamais dans le chat.

### `cron-secrets.local.json`

Les tokens `CRON_SECRET` des 10 jeux, gardés en local (gitignoré) : ce sont ceux
des Workers, qui protègent `/api/push-send`, et `poser-secrets.mjs` (kit du
portage, dans OverwatchDLE) les y a posés. `node scripts/check-secrets.mjs
--live` les teste contre les vrais sites. `scripts/collect-secrets.mjs` les avait
assemblés en août 2026 depuis les dossiers des jeux, du temps de Vercel.

## Lancer la reconstruction

```bash
gh workflow run daily-rebuild.yml --repo Tristan-Laine/taxon-cron
```

À n'importe quelle heure (voir plus bas). Le workflow logue une ligne `ok <id>` par
jeu et se termine en erreur en listant les jeux qui ont échoué, sans jamais
interrompre la boucle.

## L'ancienne planification

Jusqu'au 15 décembre 2026, `daily-rebuild.yml` partait tout seul à 10:13 et 10:43
UTC. Deux choses à savoir avant d'en remettre une :

- **GitHub n'est pas ponctuel.** Les minutes rondes (`:00`, `:10`) sont ses
  créneaux les plus chargés et les runs y sont souvent supprimés en silence : les
  anciens crons par repo, calés sur `0 * * * *`, ne tournaient qu'entre 33 % et
  65 % du temps. Même aux minutes 13 et 43, ces deux runs sont partis entre 13:27
  et 21:14 UTC du 27 août au 10 septembre 2026. Si les deux sautaient, rien ne
  tournait et rien ne le signalait.
- **La limite de 10:00 UTC n'existe plus.** Un build plus tôt pouvait montrer sur
  `/answers` les réponses d'un jour encore joué en UTC-10. Depuis le 16 décembre
  2026, chaque jeu construit cette page pour la veille du jour à UTC-12, finie
  partout quelle que soit l'heure du build.

L'en-tête du workflow garde le détail de l'ancien fonctionnement.
