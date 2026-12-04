# Cyroxen HTML Email Templates

Production-ready, dark-mode-safe, responsive HTML email templates matching the **Cyroxen Security Operations** design system. Built with table-based layouts, inline styles, VML Outlook button fallbacks, and the real Cyroxen brand mark for reliable rendering across **Gmail, Outlook (Windows/Mac/Web), Apple Mail, and AWS SES**.

## Files

| File | Purpose |
| --- | --- |
| `cyrexon-logo.png` | Cropped 96×96 Retina-ready Cyroxen brand mark (transparent background, rendered at 32×32 inside the `#0f203a` header badge). |
| `reset-password.html` | Password reset transactional email with CTA, expiry/security notice, and copyable fallback URL. |
| `general-template.html` | Modular master template adaptable for Critical Alert Digests, MFA Notices, New Device Sign-Ins, Admin Invites, and Weekly SOC Reports. |

## Brand Logo Asset (`cyrexon-logo.png`)

Both templates reference the real Cyroxen mark via `<img src="cyrexon-logo.png" width="32" height="32" alt="Cyroxen" ... />` so opening either `.html` file locally in a browser previews the real logo immediately.

Before sending through **AWS SES** in production, swap `src="cyrexon-logo.png"` using one of two approaches:

1. **Hosted HTTPS URL (Recommended for AWS SES):**
   Point `src` to the deployed frontend asset (`public/cyrexon-mark.png`, 256×256) or your S3/CloudFront CDN:
   ```html
   <img src="https://<domain>/cyrexon-mark.png" width="32" height="32" alt="Cyroxen" ... />
   ```
   This works with both standard `SendEmail` and SES `SendTemplatedEmail` with minimal payload size.

2. **Inline CID Attachment (`cid:cyrexon-logo`):**
   Replace `src="cyrexon-logo.png"` with `src="cid:cyrexon-logo"` and attach `email-templates/cyrexon-logo.png` as an inline MIME part (`Content-ID: <cyrexon-logo>`, `Content-Disposition: inline`) when sending raw MIME via `SendRawEmail` (e.g., with `MimeKit` in .NET). This displays the logo even in strict corporate mail clients that block remote images.

---

## Placeholders

### 1. `reset-password.html`

| Placeholder | Example Value | Notes |
| --- | --- | --- |
| `{{USER_NAME}}` | `Alex Rivera` | Recipient's display/first name (HTML-encode before replacing). |
| `{{RESET_URL}}` | `https://app.cyrexon.io/reset?token=...` | Used in the CTA button, Outlook VML button, and monospace fallback block. |
| `{{EXPIRES_MINUTES}}` | `30` | Token expiry window in minutes. |
| `{{YEAR}}` | `2026` | Current 4-digit year for the copyright footer. |
| `{{SUPPORT_EMAIL}}` | `soc-support@cyrexon.io` | Used in the footer `mailto:` link and display text. |

### 2. `general-template.html`

Remove any optional commented section (`SECTION 2`, `SECTION 4`, `SECTION 5`, `SECTION 6`) that a given notification does not need.

| Placeholder | Section | Example Value |
| --- | --- | --- |
| `{{CATEGORY_BADGE}}` | Section 2 (Optional) | `CRITICAL ALERT` / `SECURITY NOTICE` / `ACCOUNT ACCESS` |
| `{{EMAIL_TITLE}}` | Section 3 (Required) | `Critical intrusion detected on prod-web-02` |
| `{{EMAIL_INTRO}}` | Section 3 (Required) | `Cyroxen detected anomalous lateral movement requiring immediate triage.` |
| `{{DETAIL_1_LABEL}}` / `{{DETAIL_1_VALUE}}` | Section 4 (Optional) | `Host` / `prod-web-02.internal` |
| `{{DETAIL_2_LABEL}}` / `{{DETAIL_2_VALUE}}` | Section 4 (Optional) | `Source IP` / `198.51.100.42` |
| `{{DETAIL_3_LABEL}}` / `{{DETAIL_3_VALUE}}` | Section 4 (Optional) | `Detected (UTC)` / `2026-11-30 13:15:04Z` |
| `{{DETAIL_4_LABEL}}` / `{{DETAIL_4_VALUE}}` | Section 4 (Optional) | `Severity` / `CRITICAL (P1)` |
| `{{CALLOUT_TITLE}}` | Section 5 (Optional) | `Recommended next step` |
| `{{CALLOUT_BODY}}` | Section 5 (Optional) | `Isolate the affected host from the Cyroxen console and rotate active session tokens.` |
| `{{CTA_LABEL}}` | Section 6 (Optional) | `Open incident in Cyroxen` |
| `{{CTA_URL}}` | Section 6 (Optional) | `https://app.cyrexon.io/incidents/INC-4821` |
| `{{YEAR}}` | Section 7 (Required) | `2026` |
| `{{FOOTER_NOTE}}` | Section 7 (Required) | `Automated alert from Cyroxen SOC · Manage preferences in Settings` |

### Semantic Accent Colors (`general-template.html`)

Swap the accent hex on the top 3px card bar, `{{CATEGORY_BADGE}}` text, and callout left border (`border-left: 3px solid ...`) based on severity:

- **Primary / Info:** `#38bdf8`
- **Critical / Alert:** `#ef4444`
- **Warning / High:** `#f97316`
- **Resolved / Success:** `#22c55e`

---

## AWS SES & .NET Integration Notes

1. **Simple `.NET` `String.Replace` rendering** (always HTML-encode user-provided text with `WebUtility.HtmlEncode`, and validate URLs before injection):

```csharp
using System.Net;

var template = await File.ReadAllTextAsync("email-templates/reset-password.html");

var htmlBody = template
    .Replace("{{USER_NAME}}", WebUtility.HtmlEncode(user.DisplayName))
    .Replace("{{RESET_URL}}", resetUrl) // validate HTTPS URL first
    .Replace("{{EXPIRES_MINUTES}}", "30")
    .Replace("{{YEAR}}", DateTime.UtcNow.Year.ToString())
    .Replace("{{SUPPORT_EMAIL}}", "soc-support@cyrexon.io");
```

2. **AWS SES native templates (`SendTemplatedEmail` / SES v2):**
   - Both files already use `{{PLACEHOLDER}}` Handlebars syntax, which is directly compatible with **AWS SES Email Templates** (`CreateEmailTemplate` + `SendEmail` with `TemplateData` JSON) if you prefer storing templates in SES instead of rendering in .NET.
3. **Deliverability tip:** Always pass a matching plain-text `Text` body alongside `Html` in your SES request so spam filters and text-only SOC alerting clients handle the message cleanly.
