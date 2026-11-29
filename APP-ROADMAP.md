# AMU meal marketplace development roadmap

## How to use this roadmap

Work through the steps in order. Copy the shared context and one numbered step into chat with the request below. Review the resulting prompt, then send it back when you want implementation to begin.

> Turn this roadmap step into a detailed implementation prompt. Include the objective, dependencies, scope, deliverables, edge cases, acceptance criteria, and verification commands or checks. Use the current project state where available. Generate the prompt only and wait for me to send it back before making changes.

## Shared context

Build a mobile-first marketplace for AMU students to discover and compare affordable home-style meals from Aligarh kitchens. Start with dinner pickup in Dodhpur and Sir Syed Nagar. The first release covers student browsing and comparison, kitchen offer and booking management, and marketplace administration. Use sample data for development and staging. Use kitchen-confirmed offers for the live catalogue.

The first student release is a mobile-first website. Students can open a shared link, including from WhatsApp, and browse kitchens, menus, and meal comparisons directly in their phone browser. Browsing requires neither an installation nor an account. Sign-in begins at booking. Kitchen and admin dashboards also run in the browser.

The proposed stack is Next.js, TypeScript, Supabase, and Vercel. Use one kitchen and one pickup window per booking. Keep delivery, subscriptions, multi-kitchen carts, and in-app payments for later releases. Live booking should have its own switch so the public catalogue can launch independently.

## Step 01 — Define MVP requirements

Specify student, kitchen staff, and admin workflows. Define the meal comparison fields, booking states, review eligibility, permission boundaries, and pilot scope. Turn each requirement into a testable acceptance criterion.

**Done when** the requirements cover browsing, comparison, availability, booking, pickup, feedback, and common failures such as sold-out meals, rejected requests, and cancellations.

## Step 02 — Design the mobile screens

Design browse and search, meal details, comparison, booking review and status, the kitchen offer editor and order queue, and the admin console. Cover narrow screens and loading, empty, sold-out, unknown-price, and error states. Use clearly labelled sample meals and reviews.

**Done when** the prototype shows how a student compares two dinners, how a kitchen processes a booking, and how an admin publishes or hides an offer.

## Step 03 — Set up the project and environments

Create the application structure, local run instructions, environment variable template, and lint, type-check, and build commands. Set up development and staging credentials separately from production credentials.

**Done when** the app starts locally from documented steps and passes lint, type checking, and a production build.

## Step 04 — Build the database and access rules

Add migrations and sample data for kitchens, staff assignments, meals, daily offers, bookings, booking history, reviews, and support cases. Store money in integer paise. Use Asia/Kolkata for service dates and cutoffs. Add role-based access for students, kitchen staff, and admins.

**Done when** the database can be recreated from migrations and sample data, and access checks show that kitchen staff and students can only access private records assigned to them.

## Step 05 — Build the kitchen catalogue and publishing tools

Give kitchen staff and admins a way to enter meals and daily offers with contents, portions, dietary information, price and fees, capacity, cutoff, and pickup details. Add admin approval and hide controls. Exclude draft, suspended, and expired offers from public browsing.

**Done when** two sample kitchens can publish current offers and an admin can remove an offer from public view.

## Step 06 — Build student discovery and comparison

Add public browsing, search, locality and budget filters, meal details, and comparison for two or three meals. Show total price, contents, portions, pickup details, availability, and review count. Label unknown prices and exclude them from confirmed-budget results.

**Done when** a student can open a shared link on a phone and compare two current meals in the browser without installing anything or signing in.

## Step 07 — Build booking and the kitchen order queue

Require student authentication at booking. Add stock holds, booking confirmation, and status history. Support requested, confirmed, ready, collected, rejected, expired, and cancelled states. Validate the price, stock, and cutoff on the server. Preserve the agreed price and pickup details on each booking.

**Done when** concurrent requests cannot reserve the last serving twice, a retry cannot create duplicate bookings, and rejected or expired requests release their holds.

## Step 08 — Add reviews, support, and reporting

Allow one review per collected booking. Capture taste, portion, and value feedback. Let admins moderate reviews and track delays, cancellations, complaints, and any refunds due. Report on requested and collected bookings, repeat orders, and cancellations.

**Done when** a student can review a collected meal, an admin can trace and resolve a support case, and the reported counts match the sample order history.

## Step 09 — Deploy and verify staging

Connect the staging environment to hosting, apply migrations, and load synthetic data. Exercise the student, kitchen, and admin flows. Check access boundaries, last-serving concurrency, duplicate submissions, expired cutoffs, changed prices, cancellations, and mobile usability.

**Done when** the full flow works on a phone against staging data and the critical failure and access checks pass.

## Step 10 — Deploy the production catalogue

Configure the production database, secrets, domain, HTTPS, backups, and error monitoring. Apply migrations and publish kitchen-confirmed offers with approved photos and current details. Deploy with live bookings disabled.

**Done when** real offers can be browsed and compared on a phone and an admin can update or withdraw them in production.

## Step 11 — Enable limited live booking

Confirm seller credentials, applicable platform requirements, the pickup process, and who handles payments, receipts, cancellations, and refunds. Run an end-to-end rehearsal using the actual operating flow. Open booking for a limited area and meal window, then monitor pending orders, stock, cancellations, and support.

**Done when** the first live bookings can be fulfilled, any exceptions have a clear owner, and booking can be paused without hiding existing order statuses.
