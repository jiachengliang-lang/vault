# Surface: the Vault web app (all routes)

Mode: Operate. Visitors: engineers evaluating the project from the demo link or repo, for a minute
or two. Job: pay, read orders, edit profile, try the simulated outage. Untouched: routes, behavior,
copy the tests rely on, accessibility guarantees, CSP (self-hosted assets only), 150 KB JS budget.
Avoid: stiff bank look, generic template look.

## Direction contract

THESIS: Every payment attempt is a numbered claim ticket you keep until it is honoured once; the UI
shows the ticket. Refuses the grey-card fintech dashboard with one blue button.

OWN-WORLD: Coat-check / dry-cleaner claim tickets. Deep teal-ink shell bar, pale teal-tinted ground,
white paper surfaces, warm ticket orange for the primary action and the ticket number. Atkinson
Hyperlegible Next for UI, Atkinson Hyperlegible Mono for amounts, IDs and ticket numbers. Tickets
are paper with punched side notches and a dashed perforation separating the stub.

STORY: The visitor pays and gets a ticket stub with a number; during an outage the same number rides
every retry, and the stub says it was charged once. Orders read as a tidy ledger of stubs.

FIRST VIEWPORT: Teal bar (wordmark, nav, theme, sign out). Checkout: amount field and orange Pay on
the left; the right column is the ticket: empty "your ticket prints here" slot, then the stub.

FORM: Claim ticket, 1st of my list. seed: none (unavailable)

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
