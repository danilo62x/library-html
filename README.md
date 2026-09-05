# Library / Static HTML

[Leia em português](./README.pt-BR.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE) ![Free](https://img.shields.io/badge/price-free-brightgreen)

A public library with both of its sides, built with plain HTML, vanilla JavaScript and Tailwind CSS v4: the catalogue where readers search and reserve, and the desk where the librarian lends, takes returns and settles fines. Availability is never a stored flag — it is the count of copies not currently on loan, so a return changes the catalogue on the spot. Loan terms come from the reader's profile, renewal is refused while someone is waiting in the hold queue, the fine is worked out at the moment you look at it with its arithmetic shown line by line, and a returned copy promotes the next reader in the queue automatically. Sixty works, a hundred and forty-four copies, forty-five readers and two hundred and twenty loans ship as seed data, persisted to `localStorage`, so nothing needs a backend.

Live preview: https://template.dev.br/preview/library-html/

## Pages included

17 screens, covering the public catalogue and the authenticated area:

- Home: search, new arrivals, most borrowed, featured collections, opening hours and branches
- Catalogue: search by title, author or ISBN with filters for subject, language, year and available-only
- Work: the record, synopsis, subjects, **every copy with its accession number and state**, a reserve button and related works
- My shelf: active loans with due dates and lateness, queued holds with your position, history and outstanding fines
- How it works: terms per profile, renewal rules, the fine table and an FAQ accordion
- Login and Register: standalone auth screens
- Dashboard: loans today, returns, overdue, outstanding fines, a circulation-per-day chart, most borrowed works and critical overdues
- Circulation: three tabs — **Lend** (reader → copy, applying the profile's term), **Return** (works out the fine and promotes the queue) and **Renew** (refuses when a hold is waiting)
- Collection: CRUD for works — ISBN, title, authors, publisher, year, subjects, language, replacement value
- Work admin: tabs for the record, the copies (accession number, state, write-off) and the circulation history
- Readers: CRUD with profile, standing, items on hand and debt
- Holds: the queue per work, position, pick-up deadline and expiry
- Fines: open, paid and waived, each with the arithmetic behind it and a settle action
- Reports: circulation by month, subject and profile; average lateness; shelf-sitters
- Settings: profile, library, rules (terms, fine per day, hold validity), theme and language
- Not found: 404 page

## What makes it a library and not a generic admin

- **Work × copy.** The work (ISBN) is the bibliographic record; the copy is the physical object, with an accession number and a state of its own — on the shelf, on loan, under repair, lost. Availability is derived from the count of free copies, never from a saved field.
- **Term per reader profile.** Student 7 days / 2 renewals, teacher 21 / 4, community 14 / 1. The due date and the item limit come from the profile, and the screen says which rule applied before you confirm. A due date never lands on a Sunday.
- **Renewal blocked by a hold.** If the work has a queue, renewal is refused and says how many readers are waiting.
- **Derived fine.** `days late × rate per day`, capped at the work's replacement value, waived for exempt profiles. Worked out on the spot, with the arithmetic line by line; never stored.
- **Hold queue with an expiry.** When a copy comes back, the first hold in line becomes "ready for pick-up" for N days; once it lapses it passes to the next reader automatically and the previous one is marked as not collected.

## Tech stack

- Static HTML pages — one file per screen, no framework
- Tailwind CSS v4 compiled by the Tailwind CLI into `assets/css/tailwind.css`
- Vanilla JavaScript in `assets/js/`, loaded as classic scripts — no bundler at runtime
- State kept in `localStorage`, mirroring the store shape of the other stacks
- Client-side i18n from `assets/i18n/*.json` (en, es, pt-BR)
- ApexCharts 3.49 from a CDN
- Web app manifest and service worker for the installable PWA

## Requirements

- Node.js 18 or newer
- npm

## Getting started

```bash
npm install
npm run build
npm run dev
```

`npm run build` compiles the stylesheet; `npm run dev` serves the folder. Any static file server works — the pages have no build-time templating. Demo credentials:

- `bibliotecario@acervo.com` / `demo123`

Any non-empty email and password logs in; the pair above is the account suggested on the login screen and the one the seed data belongs to.

## Build for production

```bash
npm run build
```

Recompiles `assets/css/tailwind.css`. Deploy the folder as-is to any static host.

## Project structure

```
.
├── *.html             one file per screen
└── assets/
    ├── css/           app.css (source) and tailwind.css (built)
    ├── i18n/          en.json, es.json, pt-BR.json
    └── js/            data.js, query.js, lb.js, state.js, auth.js,
                       i18n.js, format.js, icons.js, bind.js, layout.js
```

`data.js` is the deterministic seed, `query.js` holds the business rules as pure
functions, `lb.js` is the domain store and `layout.js` is the shared UI: the
components, the three shells and the re-render loop. Every page declares a
`window.renderPage()` and a `data-shell` on its `<body>`.

## Theming and customization

Tailwind CSS v4 is configured in CSS, not in a JavaScript config file. The stylesheet imports Tailwind, declares the dark variant and defines the design tokens inside `@theme`: the Outfit font family, extra breakpoints and the brand color ramp (`--color-brand-25` through `--color-brand-950`). Semantic surface tokens use the `--tx-` prefix. Dark mode is a class on the root element, toggled at runtime and persisted. Subject colours and icons are data, so adding a subject is a data change rather than a template change. The circulation rules — term, item limit, renewals, fine per day, hold validity — live in Settings and every screen reads from there.

## Internationalization

Three locales ship with the template: English, Spanish and Brazilian Portuguese. The browser language is detected on first load and the header switcher persists the choice. Plurals use the CLDR rules of the active language via `Intl.PluralRules`, so counts read correctly in all three. Dates, currency and day counts are formatted per locale.

## The same system in other stacks

The same system exists in five stacks, all sharing the screens and the visual identity, and all of them are free:

- React 19: https://github.com/danilo62x/library-react
- Vue 3.5: https://github.com/danilo62x/library-vue3
- Angular 19: https://github.com/danilo62x/library-angular
- Laravel 11 + Blade: https://github.com/danilo62x/library-laravel

The full catalog of free and paid templates is at https://template.dev.br

## Support this project

This template is free and MIT licensed. If it saves you time, you can support the work with a donation at https://template.dev.br/doar?template=library-html

## License

[MIT](./LICENSE), copyright 2026 Danilo Quinelato.
