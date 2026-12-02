---
name: Vault
description: A payments web app where every payment attempt is a numbered claim ticket.
colors:
  shell-teal: '#10393f'
  shell-ink: '#f0f7f5'
  shell-muted: '#a8c8c3'
  shell-line: '#2b5a60'
  shell-accent: '#ffb48c'
  ticket-orange: '#c2410c'
  ticket-orange-hover: '#a5360a'
  ticket-paper: '#ffe9d9'
  ticket-ink: '#9a3412'
  teal-link: '#0a6767'
  ground: '#eaf2f0'
  paper: '#ffffff'
  sunken: '#f2f7f6'
  ink: '#0f2a2e'
  muted-ink: '#48636a'
  hairline: '#c4d6d2'
  success: '#17663a'
  success-bg: '#e2f3e8'
  danger: '#b42318'
  danger-bg: '#fdecea'
  warning: '#855600'
  warning-bg: '#fbf0d9'
  info-bg: '#ddeeeb'
typography:
  page-title:
    fontFamily: 'Atkinson Hyperlegible Next, ui-sans-serif, system-ui, sans-serif'
    fontSize: '1.75rem'
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: '-0.01em'
  section-title:
    fontFamily: 'Atkinson Hyperlegible Next, ui-sans-serif, system-ui, sans-serif'
    fontSize: '1.25rem'
    fontWeight: 700
    lineHeight: 1.4
  body:
    fontFamily: 'Atkinson Hyperlegible Next, ui-sans-serif, system-ui, sans-serif'
    fontSize: '1rem'
    fontWeight: 400
    lineHeight: 1.55
  label:
    fontFamily: 'Atkinson Hyperlegible Next, ui-sans-serif, system-ui, sans-serif'
    fontSize: '1rem'
    fontWeight: 600
    lineHeight: 1.55
  amount:
    fontFamily: 'Atkinson Hyperlegible Mono, ui-monospace, Menlo, monospace'
    fontSize: '2.25rem'
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: '-0.025em'
  data:
    fontFamily: 'Atkinson Hyperlegible Mono, ui-monospace, Menlo, monospace'
    fontSize: '0.875rem'
    fontWeight: 600
    lineHeight: 1.4
rounded:
  tag: '6px'
  control: '8px'
  paper: '10px'
spacing:
  xs: '4px'
  sm: '8px'
  md: '16px'
  lg: '24px'
  xl: '32px'
components:
  button-primary:
    backgroundColor: '{colors.ticket-orange}'
    textColor: '{colors.paper}'
    rounded: '{rounded.control}'
    padding: '8px 16px'
    height: '44px'
  button-primary-hover:
    backgroundColor: '{colors.ticket-orange-hover}'
  button-secondary:
    backgroundColor: '{colors.paper}'
    textColor: '{colors.ink}'
    rounded: '{rounded.control}'
    padding: '8px 16px'
    height: '44px'
  button-shell:
    backgroundColor: '{colors.shell-teal}'
    textColor: '{colors.shell-ink}'
    rounded: '{rounded.control}'
    padding: '8px 16px'
    height: '44px'
  input:
    backgroundColor: '{colors.paper}'
    textColor: '{colors.ink}'
    rounded: '{rounded.control}'
    padding: '10px 12px'
  status-tag-paid:
    backgroundColor: '{colors.success-bg}'
    textColor: '{colors.success}'
    rounded: '{rounded.tag}'
    padding: '2px 8px'
  ticket-stub:
    backgroundColor: '{colors.ticket-paper}'
    textColor: '{colors.ticket-ink}'
    width: '136px'
  order-chip:
    backgroundColor: '{colors.ticket-paper}'
    textColor: '{colors.ticket-ink}'
    rounded: '{rounded.tag}'
    padding: '2px 8px'
---

# Design System: Vault

## Overview

**Creative North Star: "The Claim Ticket"**

Vault's checkout reuses one idempotency key for every retry of a payment attempt, so a payment
made during an outage is charged once. The interface turns that key into something a person
already understands: a numbered claim ticket from a coat check or a dry cleaner. You hand over the
payment, you get a ticket, and the same ticket comes back to you however many times the counter
has to look. The ticket, its punched notches and its perforated orange stub are the one signature;
everything else is a calm, familiar working product.

The shell is a deep teal bar over a pale teal ground, with white paper surfaces. Orange belongs to
two things only: the action the page exists for (Pay) and the ticket's number. Type is Atkinson
Hyperlegible Next, a face drawn for legibility, with its Mono sibling for money, IDs and ticket
numbers. Light and dark themes are the same world; dark follows the system by default.

**Key Characteristics:**

- A numbered ticket stub carries the payment story on every relevant screen.
- Orange is rare and therefore meaningful: one primary action, plus ticket numbers.
- Money and identifiers are set in mono; everything a person reads is in the sans.
- Standard controls, standard navigation; the world shows up in color, type and the ticket.

## Colors

Restrained in area, committed in character: a coloured shell and tinted ground, one warm accent,
and state colors that only appear where they carry meaning.

### Primary

- **Ticket Orange** (`ticket-orange`): the Pay button and other primary actions. In dark theme it
  lightens (#ff8f5a) and its label turns dark, to keep contrast.
- **Ticket Paper / Ticket Ink** (`ticket-paper`, `ticket-ink`): the ticket stub, order chips, the
  demo banner, text selection.

### Secondary

- **Shell Teal** (`shell-teal`): the header bar on every page, including sign-in and not found.
  Text on it is `shell-ink`; inactive nav and secondary details are `shell-muted`; the wordmark's
  ticket and the active-nav underline are `shell-accent`.
- **Teal Link** (`teal-link`): every in-text link and the order-date links. Links are never orange.

### Neutral

- **Ground** (`ground`): the page. **Paper** (`paper`): cards, tables, tickets, inputs.
  **Sunken** (`sunken`): table headers, row hover, skeletons, inline code. **Ink** / **Muted Ink**:
  body and secondary text, both tinted teal, never grey. **Hairline**: borders and dividers.

### Named Rules

**The Two Jobs of Orange Rule.** Orange means "act here" or "this is your ticket". Nothing else is
orange: not links, not icons, not decoration.

**The Tinted Grey Rule.** No neutral is a true grey. Every neutral leans toward the teal ground.

## Typography

One family in two voices. Atkinson Hyperlegible Next (400, 600, 700) carries headings, labels,
body and buttons; Atkinson Hyperlegible Mono (400, 600) carries amounts, order IDs, ticket numbers,
the user ID and request IDs. Both are self-hosted (latin subset) because the gateway's CSP allows
only its own origin. Fixed rem sizes, no fluid type.

### Hierarchy

- **Page title** (1.75rem, 700): one per page, takes focus after navigation.
- **Section title** (1.25rem, 700): result headings, "Danger zone", dialog titles.
- **Body / Label** (1rem; 400 / 600): labels are semibold body, never small caps or tiny text.
- **Amount** (Mono 2.25rem, 600): the money on a ticket.
- **Data** (Mono 0.875rem, 600): IDs, ticket numbers, chips, the demo request log.

### Named Rules

**The Mono Means Data Rule.** Monospace appears only on values a person might compare, copy or
read back: money, IDs, ticket numbers. Never on prose or labels for flavor.

## Layout

Content sits in a 64rem column with a 16px gutter. Pages open with a title and, where it helps, one
plain sentence saying what the page is for. Checkout is two columns on large screens (form 5 :
ticket 7) and one column below 1024px. The orders table drops its Order column below 640px. Every
page reflows at 320px with no sideways scroll; the header collapses to a Menu button below 768px.
Spacing steps are 4, 8, 16, 24 and 32px, with more space above a heading than below it.

## Elevation & Depth

Paper lifts gently off the ground; nothing floats far.

### Shadow Vocabulary

- **Paper** (`0 1px 2px` at 8% plus `0 4px 14px -4px` at 14%, teal-ink shadow color): cards,
  tables, dialogs.
- **Ticket** (two drop-shadows on the ticket's wrapper): follows the notched shape the mask cuts.
- **Pay glow** (`0 2px 8px -2px` orange at 45%): only under the primary button.

### Named Rules

**The No Hard Edge Rule.** Every shadow has blur. No zero-blur offset shadows.

## Shapes

Gently rounded: 6px for tags and chips, 8px for buttons and inputs, 10px for paper and tickets.
The ticket is the one shaped object: a punched semicircular notch (12px radius) at each end of
its perforation, and a 2px dashed perforation line in ticket ink at 45%.

## Components

### Buttons

44px tall, semibold, 8px radius. Primary is ticket orange; secondary is paper with a hairline that
darkens on hover; danger is red; "shell" is outlined for the teal bar. Pressing nudges the button
down 1px; loading shows a spinner beside the label and disables the button.

### Chips

Status tags are tinted fills with a small dot and a word (Paid, Pending, Declined), never color
alone. Order chips are ticket paper with the order's short number in Mono.

### Cards / Containers

Paper surfaces with a hairline and the Paper shadow. Never nested. Tables run edge to edge inside
their card, with a sunken header row and a sunken row hover.

### Inputs / Fields

Semibold label above, 1.5px hairline border, darkening on hover and turning orange on focus, plus
the orange focus ring. Hints sit below in muted ink; errors below in red, semibold, with an error
icon, linked to the field. The amount field has a "$" prefix and Mono 1.25rem digits.

### Navigation

A teal header bar on every page: the wordmark (a tilted ticket icon plus "Vault"), then Checkout,
Orders and Profile, the theme menu, the user ID in Mono and Sign out. The current page is full
white with an orange underline; the others are muted teal. Below 768px the links fold behind a Menu
button.

### Ticket

The signature component. A paper body (status, amount, details) and a perforated stub showing a
label and a number in Mono. Checkout prints one per payment attempt, numbered from its
idempotency key, and keeps the same number on every retry; order detail prints one numbered from
the order ID. On a phone the stub moves below the body and the perforation turns horizontal. It
prints in once, unrolling downward over 260ms; with reduced motion it simply appears. Before the
first payment, a dashed ticket-shaped slot says where the ticket will print.

## Do's and Don'ts

### Do:

- **Do** keep a ticket's number identical across retries of one attempt; that sameness is the point.
- **Do** give every state honest text: processing, retrying with its count, declined, failed with
  a request ID.
- **Do** use the drawn icon set (24px grid, 2px round strokes) for any new icon.
- **Do** theme browser surfaces from the palette: selection, caret, scrollbars, focus rings.

### Don't:

- **Don't** use orange for links, decoration or inactive states.
- **Don't** set prose or labels in Mono to look technical.
- **Don't** use text glyphs (arrows, checkmarks, emoji) as icons.
- **Don't** add colored side stripes to alerts or cards, or nest cards.
- **Don't** load fonts or assets from other origins; the CSP blocks them.
