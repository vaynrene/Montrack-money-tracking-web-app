# MonTrack V6

MonTrack V6 continues MonTrack V5, the version previously published on GitHub. V6 is a personal expense ledger with a local demo and a Supabase-backed account mode.

## Run and build

From the project folder, install dependencies with `npm.cmd ci`. Run `npm.cmd run dev:portable` and open `http://127.0.0.1:4173/`. Use **Open demo ledger** for sample data. For account mode, use `.env.example` as the template for your local Supabase settings in `.env.local`.

- `npm.cmd run build` generates `dist-portable/` for Live Server or deployment. Open `dist-portable/index.html` through an HTTP server.
- `npm.cmd run dev` starts the optional Vite development server. `npm.cmd run build:vite` writes its build to `dist/`.

## Where to make changes

| Folder | What belongs there |
| --- | --- |
| `src/` | App HTML, CSS, browser modules, and offline worker source |
| `assets/` | Original wallpaper, Home Screen icon, and tab favicon |
| `scripts/` | Portable build and local server |
| `supabase/` | Database migrations and the account-deletion Edge Function |

Edit the source files and regenerate the build output. `dist-portable/` copies the modules, artwork, and browser libraries it needs to run on its own. `node_modules/` is restored by npm from `package-lock.json`. Build output, dependencies, and local environment settings are excluded by `.gitignore`.

## Set up a new backend

For your own instance, apply the SQL files in `supabase/migrations/` in filename order to a new Supabase project. Deploy the `delete-account` Edge Function to that project. Configure the Auth Site URL and recovery redirect for your deployment, and configure SMTP for public email signup and password recovery.
