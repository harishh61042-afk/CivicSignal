# Citizen guide

## Create an account

Open the app and choose **Start a report** or **Create a citizen account**. Supply a name, email and password meeting the displayed 12-character complexity requirement. The API only permits citizen self-registration. Sign in afterward; the app keeps authentication in HttpOnly cookies.

## Submit and track a report

1. Choose **Report an issue** and enter a clear title and description of a public issue.
2. Choose the closest category or request an AI suggestion. Review the suggestion; it is not a probability or municipal decision.
3. Add a photo of the issue. The image is validated and re-encoded before it is stored.
4. Choose **Use my location** to grant one-time browser geolocation access, click the map, or enter latitude/longitude. The browser does not continuously track location.
5. Submit the report. Record the generated reference and view any nearby duplicate suggestions. You can follow an existing public issue if it already describes the same problem.

Use **My reports** and the complaint timeline to check status changes, notes and assignment progress. **Nearby issues** shows open public issue context without reporter identity or private photos. Followed reports send in-app updates according to preferences.

## Account and feedback

Open **Profile** to update name/phone, change your password or manage notification settings. After a report is resolved, use the feedback action to rate the outcome or report that it remains unresolved. Use the privacy request section to submit a personal-data deletion request; an administrator must review it. Approval anonymizes the account but preserves report accountability history.

## If something goes wrong

- A report with an AI outage can still be submitted; staff will see manual review status.
- If the map style is unavailable, enter coordinates. The public map tile service requires internet access.
- Use **Forgot password**. In local Docker development, reset messages are in Mailpit at `http://localhost:8025`.
- CivicSignal is not an emergency service. Contact the appropriate local emergency response service for immediate danger.
