# Repository Guidelines

## Project Structure

Homefin is a Next.js App Router marketplace for student dinner pickup. Routes and UI live in `app/`, with feature-level server actions in `actions.ts` and data access in `data.ts`. Shared styles live in `app/globals.css`. The health endpoint lives in `app/api/health/route.ts`. See `docs/architecture.png` for the booking flow.

Database migrations, the synthetic seed, and integration checks live in `supabase/migrations/`, `supabase/seed.sql`, and `supabase/checks/`, respectively.

## Development Commands

- Use Node.js 22 and run `npm ci` to install locked dependencies. If needed, copy `.env.example` to `.env.local` and use development credentials.
- Run `npm run dev` to serve the app at `http://localhost:3000`.
- Run `npm run lint`, `npm run type-check`, and `npm run build` before opening a pull request. These run ESLint, generate route types and check TypeScript, and build for production, respectively. Use `npm run start` to serve the build.

## Coding Style

Use two-space indentation, double quotes, and semicolons in TypeScript. Use PascalCase for React components and kebab-case for multiword filenames. Follow App Router conventions such as `page.tsx`, `route.ts`, and `[id]`. Follow the existing timestamped SQL migration naming pattern.

## Testing

Start local Supabase with `supabase start`. On a disposable local database, run `supabase db reset --local` to apply migrations and load the seed. Run the SQL checks with `psql` as shown in `README.md`. Name new checks after the workflow they cover, such as `booking-failures.sql`. For booking concurrency or expiry changes, run `node supabase/checks/booking-race.mjs` with `LOCAL_SUPABASE_KEY` set.

## Commits and Pull Requests

Use short, descriptive commit subjects. In the PR, summarize the change and verification, link relevant issues, and include screenshots for visible UI changes.

## Automatic UI and UX skill selection

For UI and UX work, automatically select and read the installed skills whose scope matches the task. Apply their guidance without waiting for the user to name a skill. Use multiple skills when they cover distinct parts of the task.

- `ui-ux-pro-max` for UX flows, design systems, and decisions about layout, typography, color, and accessibility.
- `frontend-design` for designing and implementing frontend pages and components.
- `impeccable` for critiquing, refining, and polishing interfaces.
- The relevant Emil Kowalski skill for interface animation, gestures, prototyping, UI library selection, or native Apple and Expo work. For example, use `review-animations` to review existing motion and `animation-performance` to investigate rendering performance.
- `make-interfaces-feel-better` for interaction details, visual feedback, transitions, and microinteractions.

Read each selected skill's `SKILL.md` before starting the work it covers. Follow the user's requirements and the project's existing design conventions.
