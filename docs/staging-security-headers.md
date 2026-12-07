# Part 2 — Staging frontend security headers

Render static sites use dashboard/Blueprint header rules, not the `_headers` file. See https://render.com/docs/static-site-headers.

## Apply to staging only

1. Open the Render static site serving `aceclock-staging.onrender.com` (not the API service and not production).
2. Open Settings → Headers. For each rule below, use path `/*`. Edit matching existing rules rather than duplicating them. Keep unrelated headers and routes unchanged.
3. Save the rules and follow any deployment prompt.
4. Verify the actual HTTP responses; a successful Git push alone does not install Render dashboard headers.

### X-Content-Type-Options

Path: `/*`

```text
nosniff
```

### Referrer-Policy

Path: `/*`

```text
strict-origin-when-cross-origin
```

### X-Frame-Options

Path: `/*`

```text
DENY
```

### Permissions-Policy

Path: `/*`

```text
camera=(), microphone=(), geolocation=(), payment=(), usb=()
```

### Content-Security-Policy

Path: `/*`

```text
default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: blob: https:; connect-src 'self' https://aceclock-staging-api.onrender.com https://*.supabase.co https://api.cloudinary.com; font-src 'self' data: https://fonts.gstatic.com; manifest-src 'self'; worker-src 'none'; upgrade-insecure-requests
```

### Strict-Transport-Security

Path: `/*`

```text
max-age=31536000; includeSubDomains
```

### Cache-Control

Path: `/*`

```text
no-cache, must-revalidate
```

## Verify it yourself

1. Refresh the staging login page. In browser Developer Tools → Network, select the login document and inspect Response Headers. Confirm `content-security-policy` exists and its `connect-src` includes `https://aceclock-staging-api.onrender.com`, not the production API.
2. In a private window, use Continue with Google and sign in using an invited account. Verify the correct dashboard loads. Try sign-out and sign-in again.
3. Check admin Users, Add Department and New Project; employee dashboard and time-entry history; client Today and History. Confirm data loads and the Console has no unexpected CSP refusal messages. Use test accounts and avoid changing real attendance merely to test the policy.
4. Try mobile and desktop, and both themes.

## Build behavior and automated verification

`ACE_API_URL` (or fallback) supplies the API origin to both the browser and the security policy. Builds generate `dist/_headers` for compatible hosts and `dist/render-headers.json` with Render path/name/value rules. Use the matching artifact for each environment. Never copy the staging API origin into production settings. The frontend header source is a build template; deploy `dist`, not the raw frontend folder.

Automated checks cover staging/production/local origins, malformed URLs, retained security directives, built landing/login pages in light/dark at 390/1440px, Google authorization redirect with a test provider, rejected inline scripts and unauthorized connections, and admin create actions under HTTPS/CSP. Real Google account authentication and Render HTTP headers must be verified after applying the dashboard settings.

`script-src` permits only same-origin external scripts; no unsafe inline script execution or eval was added. Existing inline styles remain supported by the existing style policy. Supabase Auth and Cloudinary connections remain allowed. No application routes, permissions or account data changed.
