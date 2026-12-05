# Deployment

Vercel serves public storefront files only. No customer form or order API is deployed here. config.json keeps checkout disabled until the Kazakhstan backend is deployed, authenticated admin is ready, legal texts are approved, and the real Paloma account is tested.

The future browser order request must go directly to an HTTPS API hosted in Kazakhstan. Do not add a Vercel API proxy/rewrite for orders. Customer name, phone, address and comments must never enter URLs, analytics, error reports or browser storage. Backend backups must also remain in Kazakhstan.

The API origin remains unset. Set it only after verifying the provider, region and TLS, then configure the backend CORS allowlist for the exact production storefront origin. Vercel still receives storefront visitor request metadata.
