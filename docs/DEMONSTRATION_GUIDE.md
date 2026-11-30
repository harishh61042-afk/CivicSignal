# Demonstration guide

## Prepare the environment

Start the Compose stack, provision an administrator and run the optional demo seeder. Use a strong hidden password during the seed prompt. The four seeded accounts are:

| Role | Login |
| --- | --- |
| Citizen | `demo.citizen1@civicsignal.local` |
| Citizen | `demo.citizen2@civicsignal.local` |
| Roads worker | `demo.worker.roads@civicsignal.local` |
| Sanitation worker | `demo.worker.sanitation@civicsignal.local` |

All four use the password entered for the seed run. The administrator login is the email supplied during provisioning. Do not use seeded credentials for a deployed service.

## Suggested walkthrough

1. **Citizen reporting:** register or sign in as a demo citizen. Submit a fresh issue with a title, detailed description, valid photo and a location. Request the AI category suggestion and show the score explanation; the first model-backed request may take longer while the model warms.
2. **Geospatial/duplicate review:** show the nearby map or list, open a report and review candidates. Submit a second fresh report at a nearby point with similar wording to demonstrate the similarity queue. The decision remains pending until an administrator reviews it.
3. **Administrator triage:** sign in as administrator, inspect priority factors and AI fields, correct a category or add an override reason, inspect worker recommendations and assign the complaint.
4. **Field work:** sign in as the matching demo worker, view the assignment, record progress or a blocked note, add evidence, and submit completion for administrator verification.
5. **Citizen follow-up:** return to the citizen account to show timeline/notifications and leave resolution feedback after verification.
6. **Governance:** submit a data deletion request from a citizen account, review it in the administrator privacy workflow and inspect the audit log.
7. **Analytics:** adjust date/category/status filters, compare live metrics and export a CSV file.
8. **Hotspots and targets:** as administrator, open `/app/admin/hotspots` to review date/category/radius filters, then open `/app/admin/sla` to inspect configured deadlines, escalations and extensions. Demonstration SLA values do not represent official service commitments.
9. **Worker route sequence:** open `/app/admin/routes`, choose an assigned worker and starting point, and inspect the stop order. The displayed distances are straight-line estimates; use a current navigation source for road travel.
10. **Messages and live status:** open an authorized report detail as its owner, administrator or assigned worker. Send a short text update or a bounded image attachment. Status events are authenticated and refreshed by a five-second server-side poll.
11. **Resolution evidence:** submit before/after evidence through a worker update, then use the administrator view to inspect the hash/reuse signal, compare images, and accept or request replacement evidence.
12. **Language, drafts and voice:** use the language selector on a signed-in account. Save a report draft, disconnect only with non-sensitive test content, and retry when online. Voice recording requires microphone permission and the optional local model; always review its transcript.
13. **Public reporting and planning:** open `/transparency` signed out to inspect the privacy threshold and print view. Open `/app/admin/predictive-maintenance` for historical counts; forecasts remain hidden unless the local database has enough monthly history.

Seeded reports display `[DEMO]` and state that no AI analysis was run. Use fresh report submissions when demonstrating inference. A local model inference test is separate from a municipality's accuracy evaluation.

The supplied local dataset may not meet the minimum counts required to show transparency totals or hotspot clusters. Do not add synthetic records to the persistent user database merely to make charts look full. Use a disposable database and label any fixture data `[DEMO]` when a populated demonstration is required.
