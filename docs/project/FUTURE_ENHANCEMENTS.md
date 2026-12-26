# Future enhancements

1. **Evaluated computer vision:** collect a consented and representative local dataset, train or select a compatible licensed detector, measure precision/recall and demographic/geographic variation, and keep predictions explainable and human-reviewed.
2. **Street-network routing:** add locally available OpenStreetMap graph data with NetworkX or a routing service for travel-time recommendations. Current worker ranking uses department/category match, workload and availability; worker location coordinates are not collected.
3. **Operational geography:** support municipal boundaries, service zones, map tile caching, geocoding and accessibility-tested keyboard point selection without adding an unnecessary paid API dependency.
4. **Identity hardening:** verified email, MFA for staff, administrative recovery process and session/device management.
5. **Scalable services:** durable AI job queue, retries and observability, shared rate-limit storage, object storage with malware scanning, and a controlled migration/rollback process.
6. **More workflow controls:** configurable categories/status rules, SLA calendars, escalation policies, multi-department ownership and citizen-requested correction workflows.
7. **Analytics quality:** privacy-preserving aggregate reports, customizable retention, time-to-first-review metrics and accessibility-tested exports.
8. **Localization and accessibility:** translated content, WCAG audit, fully keyboard-operated map coordinate placement and screen-reader testing with assistive technology.
9. **Service evaluation:** integration tests against PostGIS and browser tests covering complete citizen, administrator and worker workflows with disposable seeded data.
