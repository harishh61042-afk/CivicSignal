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

Seeded reports display `[DEMO]` and state that no AI analysis was run. Use fresh report submissions when demonstrating inference. A local model inference test is separate from a municipality's accuracy evaluation.
