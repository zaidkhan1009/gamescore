# Deploying to Vercel (free Hobby plan)

Checked on 10 December 2026, and deployed the same day.

## Verdict: feasible

The app is static files that talk to Supabase from the browser. It needs no server code and no URL rewrites.

| Question | Answer |
|---|---|
| Cost | Free on Hobby for personal, non-commercial use. Charging players, ads or business use needs a paid plan ([summary](https://justinmckelvey.com/blog/is-vercel-free); confirm in Vercel's terms). |
| Usage limits | About 100 GB transfer a month, far above what this app needs ([fair use](https://vercel.com/docs/limits/fair-use-guidelines)). |
| Node | `package.json` pins 26.x, which Vercel offers ([versions](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions)). |
| Keeping it private | Vercel Authentication with "All Deployments" covers the live address on Hobby; only people with access in your Vercel account get in. Password protection needs a paid plan ([protection](https://vercel.com/docs/deployment-protection)). |
| Database | Supabase free projects pause after about a week without activity and must be restored by hand ([pausing](https://supabase.com/docs/guides/platform/free-project-pausing)). |

## Before sharing the link with friends

Friends will score too, so turn on sign-in first: [SIGN_IN.md](SIGN_IN.md). Without it, anyone who opens the page can add or change data.

Leave Vercel Authentication off for the live address: it admits only people in your Vercel account, which would keep friends out.

## Redeploying

Merge a pull request into `main`; Vercel deploys it. The repository is connected to the Vercel project `gamescore`; `main` is the production branch.

If a deployment fails, the previous one stays live. Open it from the Vercel dashboard under Deployments.

Changing an environment variable needs a redeploy, because the values are built into the files.

## Not covered

The app does not install as a phone app, and it needs the page already open to keep scoring offline.
