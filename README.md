# Inflora panel (deploy copy)

Generated copy. **Do not edit here**: changes are overwritten on the next deploy.

Railway builds `panel/Dockerfile` (see `railway.json`) on every push to `main`.
Data lives on a Railway Volume mounted at `/app/repo/.data`; the workspace sends it with `tools/panel-push.mjs`.
Variables: PORT=3000, SESSION_SECRET, EXEC_PASSWORD, DASHBOARD_PASSWORD, INGEST_KEY.
