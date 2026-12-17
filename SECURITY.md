# Security Policy

## Reporting a Vulnerability (Private Only)

Never open a public GitHub issue for security vulnerabilities or leaked secrets.
Report issues privately via GitHub **Security -> Advisories -> Report a vulnerability** (Private Vulnerability Reporting) or notify repository Owners privately.

## Current Security Notes

- Production security CI runs `npm audit --omit=dev --audit-level=high` without `continue-on-error: true`.
- `mongoose` was upgraded to `^9.13.6` to remediate critical/high `mongodb` driver CVEs (`GHSA-qmhq-mh7j-xr7c`, `GHSA-77w5-j825-v4qm`, `GHSA-c5cf-gf4q-92vj`).
- Note: `src/middleware/auth.ts` currently uses symmetric `JWT_SECRET` and must be migrated cleanly to the platform RS256/JWKS contract before production deployment.
