# taxon-cron

Cron central du portfolio Taxon Games. Ce repo ne contient aucun code de jeu :
uniquement ce qui déclenche les tâches planifiées des 10 DLE.

| Quoi | Cadence (UTC) | Ce qu'il fait |
|---|---|---|
| `daily-rebuild.yml` | 10:13 et 10:43 (en pratique l'après-midi) | `POST` sur le deploy hook Cloudflare de chaque jeu (rollover des pages du jour), **une seule fois par jour** : le second run s'arrête si le premier a réussi |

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

Après : **26 jobs par jour au total**. Même travail, ~780 min/mois. Depuis que le
push est chez Cloudflare, il n'en reste que 2 par jour : la reconstruction.

Ajouter un jeu au portfolio ne coûte donc plus rien en minutes Actions.

## Ajouter ou retirer un jeu

1. Éditer `sites.json` (`id`, `name`, `domain`).
2. Ajouter son deploy hook dans le secret `DEPLOY_HOOKS` (`poser-hook.bat`).

Un jeu présent dans `sites.json` mais absent de `DEPLOY_HOOKS` est **ignoré avec
un warning**, pas une erreur : on peut donc ajouter le site d'abord et le hook
ensuite. En revanche il ne sera pas reconstruit tant que le hook manque.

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

## Tester sans attendre le cron

```bash
gh workflow run daily-rebuild.yml --repo Tristan-Laine/taxon-cron
```

Jamais avant 10:00 UTC (voir plus bas). Le workflow logue une ligne `ok <id>` par
jeu et se termine en erreur en listant les jeux qui ont échoué, sans jamais
interrompre la boucle.

## Fiabilité des crons

Les minutes rondes (`:00`, `:10`) sont les créneaux les plus chargés de GitHub et
les runs y sont fréquemment supprimés en silence. Les anciens crons par repo,
tous calés sur `0 * * * *`, ne tournaient qu'entre 33 % et 65 % du temps. D'où
les minutes 13 / 43. Ne pas les ramener sur des minutes rondes.

Pour `daily-rebuild`, seule la limite basse compte : un build **avant 10:00 UTC**
pourrait spoiler UTC-10, qui n'a pas encore fini la veille. Après, c'est sans
risque, juste un peu moins frais. Et c'est ce qui se passe : du 27 août au
10 septembre 2026, GitHub a lancé ces deux runs entre 13:27 et 21:14 UTC, à
4 à 20 minutes d'intervalle.

Le second run interroge l'historique GitHub et s'arrête si un rebuild a déjà
réussi aujourd'hui après 10:00 UTC. Il ne sert donc que le jour où GitHub saute
le premier. Si les deux sautent, rien ne tourne et rien ne le signale. Détails
dans l'en-tête du workflow.
