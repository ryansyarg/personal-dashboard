# Personal Dashboard

A dark, focused productivity workspace built with React, TypeScript, Vite and Supabase.

## Features in the first build

- Email magic-link sign-in
- Cloud-saved tasks with priorities and due dates
- Custom task groups
- Overview, task list, upcoming tasks and basic insights
- Installable Progressive Web App foundation
- Responsive desktop and mobile layout

## Tech stack

- React + TypeScript + Vite
- Supabase Auth and Postgres (with Row Level Security)
- date-fns and Lucide icons
- vite-plugin-pwa

## Run locally

1. Install Node.js (LTS).
2. Clone this repository.
3. Copy `.env.example` to `.env`.
4. Run `npm install`.
5. Run `npm run dev` and open the local URL printed by Vite.

The example environment file contains the project's public URL and publishable key. These are intended for browser use; never put a Supabase secret or service-role key in frontend code.

## Supabase setup

The app uses the existing `public.task_groups` and `public.tasks` tables. Both tables have Row Level Security enabled and policies restrict records to the signed-in owner.

In Supabase Auth, add your local development URL (for example `http://localhost:5173`) to the allowed redirect URLs so email sign-in links can return to the app.
