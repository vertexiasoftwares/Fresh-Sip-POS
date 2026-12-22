# Vertexia company dashboard

Live dashboard: https://medkit-pos.web.app

The existing company username (`vertexia`) and password are preserved. Recovery goes to the existing company email using Firebase Authentication. Pharmacy owners cannot access the company dashboard.

Firebase Hosting serves `admin/dist`. The Supabase `medkit-api` function serves `/company-api/*`, validates the privately enrolled company Firebase UID and token revision, and runs licensing operations on the hosted Atlas authority. The issuer key, encrypted key vault and service-account credential remain on the backend. The browser receives a license key only after an authenticated explicit reveal/issue action.

Sessions are kept in sessionStorage, refreshed before expiry, and removed on sign-out or revoked access. The site uses a restricted CSP and denies framing. Password change requires the current password and retires prior company token revisions. Forgot password sends Firebase's recovery email; it does not need the local agency PC or SMTP.

## Deploy and verify

Operator commands from the repository root:

```powershell
npm run admin:configure-cloud
node scripts/deploy-cloud.js
npm run admin:deploy
npm run qa:company
```

The configure command enrolls the existing company account once without changing its password, saves a private recovery copy, and authorizes Hosting domains for recovery. Subsequent runs preserve password changes made in Firebase. Deployment uses the private service account in `cloud/secrets/firebase-admin.json`; never copy that file, `admin/.env`, the issuer private key or company recovery files into web assets or an installer. `admin/.env.production` contains only the public API URL.

The company QA command checks live login, refresh/logout, CORS, permanent key retrieval and activation/suspension using a disposable license fixture. It separately checks actual Firebase password change and one-time reset with a disposable identity, without sending email or changing the real company password. Its saved-login test uses the original private setup file; after changing the real company password, use a controlled test session rather than reverting the password.

`start-license-demo.ps1 -CompanyOnly` now opens the online dashboard. The legacy local Node console rejects company login after Firebase enrollment; clients and licensing do not depend on it.

## Custom domain

`admin.vertexiaagency.com` is registered with Firebase Hosting. Add a DNS-only CNAME named `admin` pointing to `medkit-pos.web.app` at the authoritative DNS provider, currently Cloudflare (`guss.ns.cloudflare.com` and `ariadne.ns.cloudflare.com`). Hostinger is the registrar, but its DNS records do not serve this domain while Cloudflare nameservers are active. Leave the existing website and nameservers in place.

Firebase provisions HTTPS after DNS ownership and routing validate. Until then, use the live `web.app` URL. The latest domain status is saved in `artifacts/company-dashboard/custom-domain.json`; deployment and QA evidence are alongside it. Free-service quotas still apply.
