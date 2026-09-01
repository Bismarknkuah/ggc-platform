import 'dotenv/config';
import { buildApp } from './app';

// Fail fast and loud on missing required config, rather than booting and
// silently producing broken output later — e.g. PUBLIC_BASE_URL unset
// doesn't crash anything, it just quietly generates QR codes and license
// verification URLs starting with "undefined/", which nobody notices
// until a scanned certificate in the field points nowhere. Found this
// by actually running the server, not by inspection.
const REQUIRED_ENV_VARS = ['DATABASE_URL', 'JWT_SECRET', 'LICENSE_SIGNING_SECRET', 'PUBLIC_BASE_URL'];
const missing = REQUIRED_ENV_VARS.filter((key) => !process.env[key]);
if (missing.length > 0) {
  console.error(`FATAL: missing required environment variable(s): ${missing.join(', ')}`);
  console.error('See backend/.env.example for the full list and what each one is for.');
  process.exit(1);
}

const app = buildApp();
const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
  console.log(`GGC Platform API listening on port ${PORT}`);
});
