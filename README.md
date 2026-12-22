# Tunnel

Monorepo **Turborepo + pnpm** :

| Dossier             | Contenu                                               | Port |
| ------------------- | ----------------------------------------------------- | ---- |
| `apps/web`          | Next.js 16 (App Router, SCSS)                         | 3000 |
| `apps/api`          | NestJS 12 (config validée par zod, Prisma)            | 3001 |
| `packages/database` | Schéma Prisma 7 + client partagé (`@tunnel/database`) | —    |

PostgreSQL tourne via Docker (`docker-compose.yml`). Il n'y a pas d'authentification.

## Prérequis

- Node.js ≥ 24, pnpm 12 (`corepack enable`)
- Docker

## Démarrage

```bash
pnpm install
cp .env.example .env                       # Postgres, Prisma, API
cp apps/web/.env.example apps/web/.env.local
pnpm db:up                                 # lance PostgreSQL
pnpm db:migrate                            # applique le schéma
pnpm dev                                   # web + api en parallèle
```

Vérification : `curl http://localhost:3001/health` → `{"status":"ok","database":"up"}`

## Scripts (racine)

| Script             | Rôle                                       |
| ------------------ | ------------------------------------------ |
| `pnpm dev`         | Lance toutes les apps en mode watch        |
| `pnpm build`       | Build (génère le client Prisma au passage) |
| `pnpm lint`        | Lint (ESLint pour web, oxlint pour api)    |
| `pnpm check-types` | Vérification TypeScript                    |
| `pnpm test`        | Tests unitaires                            |
| `pnpm db:up/down`  | Démarre / arrête PostgreSQL                |
| `pnpm db:migrate`  | Crée et applique une migration (dev)       |
| `pnpm db:deploy`   | Applique les migrations (prod / CI)        |
| `pnpm db:studio`   | Prisma Studio                              |

## Base de données

PostgreSQL tourne dans docker (`pnpm db:up`) ; Prisma s'y connecte avec `DATABASE_URL`.

1. Ajoutez un modèle dans `packages/database/prisma/schema.prisma` :

   ```prisma
   model Customer {
     id        Int      @id @default(autoincrement())
     lastName  String
     createdAt DateTime @default(now())
   }
   ```

2. Créez la migration et régénérez le client : `pnpm db:migrate` (demande un nom de migration).

3. Dans l'API, `PrismaService` s'injecte partout (module global) :

   ```ts
   @Injectable()
   export class CustomerService {
     constructor(private readonly prisma: PrismaService) {}

     findAll() {
       return this.prisma.customer.findMany();
     }
   }
   ```

## Styles (SCSS)

```
apps/web/src/styles/
├── globals.scss          # reset + thème (custom properties, mode sombre), importé par layout.tsx
└── abstracts/            # outils Sass sans sortie CSS
    ├── _variables.scss   # breakpoints, espacements, typo
    └── _mixins.scss      # up($bp), container
```

Les styles de composants sont des CSS Modules (`*.module.scss`) placés à côté du composant.
Le dossier `src/styles` est dans les `loadPaths` Sass (`next.config.ts`), donc depuis
n'importe quel fichier :

```scss
@use "abstracts" as *;

.card {
  padding: $space-md;
  @include up(md) {
    padding: $space-lg;
  }
}
```

## Configuration

Aucune URL ni aucun identifiant n'est codé en dur : tout passe par les variables
d'environnement, validées au démarrage (`apps/api/src/config/env.ts`). Une
configuration invalide empêche l'API de démarrer.

- `.env` (racine) : lu par docker compose, Prisma et l'API. En production, les
  variables d'environnement réelles sont prioritaires.
- `apps/web/.env.local` : `API_URL`, lue **uniquement côté serveur**.

Les données viennent de la base PostgreSQL, via Prisma (voir « Base de données »).
L'API NestJS appelle trois services externes :

| Service                | Variables            | Rôle                                                                                  |
| ---------------------- | -------------------- | ------------------------------------------------------------------------------------- |
| Base Adresse Nationale | `ADDRESS_FR_API_URL` | Autocomplétion des adresses (`apps/api/src/address/ban.client.ts`)                    |
| Haugazel (CRM Haulogy) | `HAUGAZEL_*`         | Catalogue des produits et simulation de prix (`apps/api/src/offers/haugazel/`)        |
| Energycom (Haulogy)    | `ENERGYCOM_*`        | Données d'un compteur PDL / PCE chez Enedis / GRDF (`apps/api/src/offers/energycom/`) |

## Offres proposées (parcours particulier)

`POST /offers/simulate` (`apps/api/src/offers/`) reprend la méthode du tunnel
Symfony, une énergie par appel :

1. **Partenaire** : celui du lien `?partner=<token>`, sinon le partenaire
   `isDefault`.
2. **Offres** : celles du partenaire en base pour l'énergie (codes `E-…` /
   `G-…`), sans les offres `C4`, dans l'ordre du back-office.
3. **Haugazel** : ne restent que les produits liés, dans le CRM, au code de
   souscription du partenaire **et** au profil particulier (`60003`).
4. **Logement** : avec un n° de compteur (changement de fournisseur pour
   l'électricité), données d'Energycom ; sinon puissance / option ou usage du
   gaz déclarés. Les règles (catégorie de contrat, option tarifaire, profil de
   consommation, consommations type) sont dans `particulier-profile.ts`.
5. **Prix** : une simulation Haugazel par offre ; une offre non chiffrable est
   retirée, une commune hors zone arrête la simulation. Mensualité = total
   annuel / 11 (11 mensualités puis une régularisation).

Le front l'appelle via `simulateOffers` (`apps/web/src/requests/backend.ts`),
qui passe par le Route Handler `/api/offers/simulate`. Les lectures du back
n'utilisent pas de Server Actions : Next les exécute une par une, un appel
lent bloquerait tous les autres.
