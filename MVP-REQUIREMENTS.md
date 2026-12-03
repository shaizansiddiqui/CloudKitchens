# Homefin MVP requirements

Homefin is a mobile-first website for AMU students to find affordable home-style dinners from participating kitchens in Dodhpur and Sir Syed Nagar, Aligarh. Students can open a shared link in their phone browser. Kitchen staff and admins use browser dashboards.

The pilot supports one kitchen and one pickup window per booking. Development and staging use clearly labelled synthetic data. Production uses kitchen-confirmed, admin-approved offers. The catalogue launches with live booking disabled. Delivery, subscriptions, multi-kitchen carts, and in-app payments are deferred.

Source: [AMU meal marketplace development roadmap](APP-ROADMAP.md).

## Workflows and acceptance criteria

| ID | Requirement | Acceptance criterion |
|---|---|---|
| S01 | Students can browse from a shared link without signing in. | On a phone in a signed-out browser, open a shared link, search by meal or kitchen, filter by locality and budget, and open a meal detail page. A query with zero matches shows an empty state. A failed load offers a retry. |
| S02 | Students can compare two or three current offers. | Compare two meals from different kitchens, add a third, and remove one. Each offer displays its meal and kitchen name, locality, contents, portion or serving size, kitchen-reported dietary and allergen information, total price and fee breakdown, pickup location and window, availability, booking cutoff, and visible review count. Missing dietary or allergen information displays as unknown. An unknown total price is labelled, excluded from confirmed-budget results, and ineligible for booking. |
| S03 | Students can see whether an offer is bookable. | A published offer with stock and an open cutoff accepts booking requests when live booking is enabled. A sold-out offer displays “Sold out” and disables booking. A published offer whose cutoff passed but whose pickup window is still current displays “Booking closed.” Draft, unapproved, hidden, suspended, and expired offers are absent from public results and unavailable through direct public links. |
| S04 | Students sign in at booking and review the terms before submitting. | Starting a booking while signed out prompts sign-in and returns the student to the selected offer if it is still available. The booking summary shows one kitchen, one pickup window, the total price, and pickup details. A successful request creates a `Requested` booking and holds stock. |
| S05 | Booking submission validates current terms and handles concurrent requests and retries. | With one serving left, two concurrent students produce exactly one booking and the other receives a sold-out result. Retrying after a lost response returns the existing booking without another hold. If the price or pickup details changed, the student sees the updated terms and must reconfirm. A passed cutoff, hidden offer, or paused pilot prevents a new request and creates zero holds. |
| S06 | Students can track and cancel their own bookings. | The student can reopen the booking and see the current status, status history, agreed total, pickup instructions, and any rejection, expiry, or cancellation reason shown to the student. A cancellation allowed by the cutoff and state rules succeeds once. An ineligible cancellation leaves the booking unchanged and shows how to contact support. |
| S07 | Students can leave feedback after pickup. | The booking owner can submit one review for a `Collected` booking with taste, portion, and value ratings. A second submission, a submission by another student, or a submission in any other state is rejected. A hidden review disappears from public feedback and the visible review count. |
| K01 | Staff manage offers for assigned kitchens. | An assigned staff member can create a draft with meal contents, portions, dietary information, price and fees, capacity, service date, cutoff, and pickup details, then submit it for approval. The draft stays private until published by an admin. Edits to an offer leave existing booking terms intact. |
| K02 | Staff can process their order queue and record pickup. | For an assigned kitchen, staff can confirm or reject a request, mark a confirmed booking ready, and mark a ready booking collected after handoff. A rejection or staff cancellation requires a reason. Each successful transition records the actor or system, timestamp, and new state. |
| A01 | Admins control marketplace publication and live booking. | An admin can approve and publish an offer, hide it, suspend a kitchen, and pause new booking requests independently of the public catalogue. Pausing bookings leaves public browsing and existing booking status pages available. Hiding an offer or suspending a kitchen preserves existing bookings for fulfilment or explicit cancellation. |
| A02 | Admins can moderate feedback and resolve pilot issues. | An admin can hide a review and create, update, and resolve a support case linked to a booking for a delay, cancellation, complaint, or refund due. A seeded history produces the expected requested, collected, repeat-order, and cancellation counts. Define repeat orders as collected bookings after the same student's first collected booking, and count each booking once per applicable metric. |
| P01 | The pilot scope and launch conditions are enforceable. | A staging rehearsal using synthetic data covers both pilot localities and all three roles. The production catalogue shows kitchen-confirmed, admin-approved dinner pickup offers only, with live booking initially disabled. Delivery, subscriptions, multi-kitchen carts, and in-app payments are out of scope. Enable pilot booking after confirming participating kitchens, pickup handoff, support ownership, and who handles payments, receipts, and any refunds. |

## Booking states

| Current state | Allowed transition and actor | Acceptance criterion |
|---|---|---|
| `Requested` | `Confirmed` or `Rejected` by assigned staff, `Expired` by the system, or `Cancelled` by the student, assigned staff, or admin | Submission holds stock. Confirmation consumes the existing hold without decrementing stock again. Rejection, expiry, or cancellation releases the hold once. A request expires at its recorded response deadline. |
| `Confirmed` | `Ready` by assigned staff or `Cancelled` by the student before the cancellation cutoff, assigned staff, or admin | The booking retains its agreed price and pickup details. Student cancellation at or after the cutoff is denied. Eligible cancellations return capacity once if the offer is still bookable. |
| `Ready` | `Collected` by assigned staff or `Cancelled` by assigned staff or admin | Only staff assigned to the kitchen can record handoff. A late cancellation records its reason and preserves the booking history. |
| `Collected`, `Rejected`, `Expired`, `Cancelled` | Terminal | A later transition fails without changing the state, stock, or history. Only `Collected` enables the review flow. |

Use Asia/Kolkata for service dates, pickup windows, and cutoffs. Use the offer's booking cutoff as the default student cancellation cutoff. Keep the request response deadline configurable and require it to be no later than pickup start. Treat simultaneous actions as competing transitions. For example, if confirmation and expiry race, exactly one succeeds.

## Permission boundaries

| Actor | Allowed access | Acceptance criterion |
|---|---|---|
| Signed-out visitor | Published catalogue and visible feedback | Direct requests for bookings, staff queues, unpublished offers, and support cases are denied. |
| Student | Public catalogue, own bookings and history, own eligible reviews | Student A cannot read, cancel, or review Student B’s booking by changing a record ID. |
| Kitchen staff | Offers and fulfilment records for assigned kitchens, including only student details needed for handoff | Staff assigned to Kitchen A cannot read or change Kitchen B’s private records, approve publication, or assign roles. |
| Admin | Publication, moderation, pilot controls, access assignments, and support across kitchens | Admin actions succeed for an admin account. The same direct requests from a student or staff account are denied and leave records unchanged. |

## Pilot checklist

- [ ] Confirm participating kitchens, staff assignments, and approved live offers in the two pilot localities.
- [ ] Approve the dinner service dates and pickup windows, capacity limits per offer, and request response deadline. Use the offer booking cutoff for confirmed-booking student cancellations unless the pilot owner approves a separate cutoff.
- [ ] Confirm how staff identify the booking at handoff and who handles delays, missed pickups, and cancellations.
- [ ] Assign owners for payment collection, receipts, refunds, and support. Confirm applicable seller and platform requirements before live booking.
- [ ] Rehearse the pilot with synthetic offers for both localities and accounts for each role. Record pass or fail against the scenarios below.
- [ ] Verify the production catalogue with live booking disabled. Rehearse pausing requests and confirm that existing booking status pages remain available before enabling the pilot.

## Staging verification

| Scenario | Requirements | Expected result |
|---|---|---|
| Open a shared link on a signed-out phone. Search, filter, open details, and exercise empty and error states. | S01, S03 | Browsing stays public. The empty state explains the absence of results and a failed load can be retried. |
| Compare two offers, add a third, remove one, and apply a budget filter when an offer price is unknown. | S02 | Comparison shows the required fields. Unknown price is labelled and the offer is excluded from confirmed-budget results and booking. |
| Try sold-out, past-cutoff, hidden, and paused offers, including a request from an already-open booking screen. | S03, S05, A01 | Public states match the offer and pilot status. Every ineligible submission creates zero bookings and zero holds. |
| Start signed out, sign in, and submit. Race two students for one serving and retry the winner after losing the response. | S04, S05 | The selected offer is restored if eligible. Exactly one booking and one hold exist. The other student sees sold out and the retry returns the original booking. |
| Change price or pickup details after the booking summary loads. | S04, S05, K01 | The updated terms require reconfirmation before a hold is created. Existing bookings retain their snapshot. |
| Reject one request and let another expire. Race expiry against confirmation at the deadline. | S06, K02 | The reasons and history are visible to the owner. Each rejected or expired request releases one hold. At the deadline expiry takes precedence, without adding a second transition. |
| Cancel a pending request and test confirmed cancellations immediately before, at, and after cutoff. Try a student cancellation after Ready. | S06, K02 | Pending cancellation releases one hold. The pre-cutoff confirmed cancellation succeeds once and returns capacity if bookable. The other student attempts fail with support guidance. |
| Confirm, mark ready, record handoff, and attempt a later transition. | S06, S07, K02 | Only assigned staff record pickup. Collected is terminal and enables feedback for the owner. |
| Review a collected booking twice, attempt a review as a different student and for a non-collected booking, then moderate the valid review. | S07, A02 | Only the first eligible review succeeds. Moderation removes it from public feedback and reduces the visible count. |
| Exercise publication, suspension, support cases, and reporting across both localities. | K01, A01, A02, P01 | Only approved current offers are public. Publication changes preserve existing bookings. An admin resolves a linked case and reporting totals match the fixture. |
| Attempt cross-account, cross-kitchen, and privileged operations from both the UI and direct requests. | S06, S07, K01, K02, A01, A02 | Unauthorized reads and writes are denied without changing any records. Authorized operations work for the owning student, assigned staff, or admin as specified. |

Count requested bookings by creation in Requested, collected bookings by entry into Collected, and cancellations by entry into Cancelled. For example, a fixture with two collections by one student, one rejected request, and one cancelled request produces four requested, two collected, one repeat order, and one cancellation across its full history.
