# Déployer CeCe

De zéro à l'app installée sur deux téléphones Android : **Supabase** (base + Edge Functions + cron)
puis **Vercel** *ou* **Cloudflare Pages** (hébergement HTTPS gratuit). Compter ~20 minutes.

Prérequis : Node ≥ 22.12, un compte [Supabase](https://supabase.com) (offre gratuite) et le
[CLI Supabase](https://supabase.com/docs/guides/local-development/cli/getting-started)
(`npm i -D supabase` puis `npx supabase …`, ou `scoop install supabase` sous Windows).

---

## 1. Créer le projet Supabase

1. Sur le dashboard : **New project** (région la plus proche, ex. `eu-west-3` Paris). Note le **Project ref**
   (`https://<PROJECT_REF>.supabase.co`).
2. **Authentication → Sign In / Providers → Allow anonymous sign-ins : ON.**
   Chaque téléphone reçoit une session anonyme ; l'accès aux données du foyer est contrôlé par RLS.
3. **Project Settings → API** : copie l'**URL** et la clé **anon / publishable** (publique, elle peut être commitée).

## 2. Générer les clés VAPID (Web Push)

```bash
npx web-push generate-vapid-keys
```

Sortie :

```
Public Key:
BOr…(87 caractères)
Private Key:
x3k…(43 caractères)
```

- La **Public Key** va dans `environment.ts` (étape 5) **et** dans les secrets Supabase.
- La **Private Key** va **uniquement** dans les secrets Supabase. Ne la commite jamais.
- Génère-les une seule fois : si tu changes de clés, chaque téléphone doit réactiver les notifications.

## 3. Lier le projet et appliquer le schéma

```bash
npx supabase login
npx supabase link --project-ref <PROJECT_REF>
npx supabase db push
```

`db push` applique `supabase/migrations/001_init.sql` : tables `households`, `household_members`, `tasks`,
`devices`, RLS, RPC `create_household` / `join_household`, Realtime sur `tasks`, extensions `pg_cron` + `pg_net`,
et le job cron `tidypulse-send-scheduled-pushes` (toutes les 15 min). Les migrations suivantes (003 objectif
de la semaine, 004 tâche notifiée, 005 pièces du foyer et fréquence libre) sont appliquées par le même `db push`.

**Mise à jour d'un projet existant :** lance `npx supabase db push` **avant** de déployer une nouvelle
version de l'app. Exemple avec 005 : sans elle, la base refuse une fréquence de 12 jours et les pièces
ajoutées ne sont pas partagées. Si une Edge Function a changé (ex. 005 : la pièce « Toute la maison » n'apparaît
plus dans le texte des notifications), redéploie les deux fonctions (section 4).

## 4. Secrets et Edge Functions

Génère deux secrets aléatoires (Git Bash / macOS / Linux : `openssl rand -hex 32` ; PowerShell :
`-join ((1..32) | % { '{0:x2}' -f (Get-Random -Max 256) })`) : un pour le cron, un pour signer les jetons des notifications.

```bash
npx supabase secrets set \
  VAPID_PUBLIC_KEY="<Public Key>" \
  VAPID_PRIVATE_KEY="<Private Key>" \
  VAPID_SUBJECT="mailto:toi@exemple.fr" \
  CRON_SECRET="<secret-cron>" \
  ACTION_TOKEN_SECRET="<secret-jetons>"

npx supabase functions deploy send-scheduled-pushes --no-verify-jwt
npx supabase functions deploy notification-action --no-verify-jwt
```

(Sous PowerShell, remplace les `\` de fin de ligne par des `` ` `` ou mets tout sur une ligne.)
`SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY` sont fournis automatiquement aux fonctions.
`--no-verify-jwt` est voulu : le cron s'authentifie avec `x-cron-secret` et le Service Worker avec un jeton HMAC signé.

### Vault : brancher le cron sur la fonction

Le job cron lit l'URL et le secret dans Supabase Vault (pour ne rien commiter). Dans **SQL Editor** :

```sql
select vault.create_secret('https://<PROJECT_REF>.supabase.co', 'tidypulse_project_url');
select vault.create_secret('<secret-cron>', 'tidypulse_cron_secret');  -- même valeur que CRON_SECRET
```

### Vérifier

```bash
curl -X POST "https://<PROJECT_REF>.supabase.co/functions/v1/send-scheduled-pushes" \
  -H "x-cron-secret: <secret-cron>"
# → {"ok":true,"results":{"<device-id>":"outside-slot" | "cooldown" | "sent" | …}}
```

```sql
-- Exécutions du cron et réponses HTTP
select status, return_message, start_time from cron.job_run_details order by start_time desc limit 5;
select status_code, content, created from net._http_response order by created desc limit 5;
```

## 5. Configurer l'app

`src/environments/environment.ts` :

```ts
export const environment = {
  supabaseUrl: 'https://<PROJECT_REF>.supabase.co',
  supabaseAnonKey: '<clé anon>',
  vapidPublicKey: '<Public Key VAPID>',
} as const;
```

```bash
npm run build   # → dist/tidypulse/browser
```

Commite et pousse sur GitHub (ou GitLab) : les deux hébergeurs ci-dessous déploient à chaque push.

## 6a. Héberger sur Vercel

`vercel.json` est fourni (build, dossier de sortie, fallback SPA, en-têtes `no-cache` pour le Service Worker).

**Via le dashboard** : <https://vercel.com/new> → importer le dépôt → *Deploy*. Rien d'autre à régler.

**Via le CLI** :

```bash
npx vercel login
npx vercel          # premier déploiement (preview), accepte les valeurs proposées
npx vercel --prod   # → https://tidypulse-<toi>.vercel.app
```

## 6b. … ou sur Cloudflare Pages

`public/_headers` (cache du Service Worker) et `.nvmrc` (Node 24) sont fournis. Pages sert automatiquement
`index.html` pour les routes inconnues (pas de `404.html`), donc le routage Angular fonctionne sans config.

**Via le dashboard** : *Workers & Pages → Create → Pages → Connect to Git*, puis :

| Réglage | Valeur |
| --- | --- |
| Framework preset | None |
| Build command | `npm run build` |
| Build output directory | `dist/tidypulse/browser` |

**Via le CLI** (déploiement direct du build local) :

```bash
npm run build
npx wrangler login
npx wrangler pages deploy dist/tidypulse/browser --project-name tidypulse
# → https://tidypulse.pages.dev
```

## 7. Installer sur les deux téléphones Android

Sur **chaque** téléphone, dans **Chrome** :

1. Ouvre l'URL HTTPS → menu **⋮ → Installer l'application** (ou « Ajouter à l'écran d'accueil »).
2. Lance CeCe depuis l'écran d'accueil.
   - Téléphone 1 : **Créer un foyer** → prénom + créneaux → choix des tâches. Note le code (ex. `APPART-482`).
   - Téléphone 2 : **Rejoindre un foyer** → saisis le code → prénom + créneaux.
3. Onglet **Foyer** → **Activer les notifications** → *Autoriser*.
4. Conseillé : *Paramètres Android → Applis → CeCe (ou Chrome) → Batterie → Non restreinte*, pour que les
   notifications arrivent à l'heure.

Les rappels arrivent pendant un créneau creux, au plus un toutes les 4 h par téléphone, et pas si quelqu'un
du foyer a validé une tâche dans les 2 dernières heures. Le cron passe toutes les 15 min : un créneau doit
durer au moins 15 min pour être sûr d'être couvert.

> Chrome limite le nombre de boutons d'une notification (`Notification.maxActions`, souvent 2) : « Autre tâche »
> peut ne pas apparaître. Un tap sur la notification ouvre l'app sur la tâche, où les 3 boutons sont disponibles.

## Dépannage

| Symptôme | Piste |
| --- | --- |
| « Connexion au serveur impossible » à la création du foyer | Anonymous sign-ins désactivé, ou URL / clé anon erronée |
| Bouton notifications : « Push indisponible » | `vapidPublicKey` vide dans `environment.ts`, ou app non installée / pas en HTTPS |
| `results` toujours `outside-slot` | Créneaux et fuseau (`devices.timezone`) : vérifie `select device_name, quiet_slots, timezone from devices;` |
| `push-failed` | `VAPID_*` différentes de la clé publique de l'app → réactive les notifications après correction |
| Boutons de notification sans effet | `ACTION_TOKEN_SECRET` manquant ; logs : *Edge Functions → notification-action → Logs* |
| Ancienne version après déploiement | Le Service Worker se met à jour au lancement suivant : ferme et rouvre l'app |
