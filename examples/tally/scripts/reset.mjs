// Restores the seeded demo data on a running dev server.
// Usage: npm run reset   (reads DEMO_EMAIL / DEMO_PASSWORD from .env)

const baseUrl = process.env.TALLY_URL ?? `http://localhost:${process.env.PORT ?? 4310}`;
const { DEMO_EMAIL, DEMO_PASSWORD } = process.env;

if (!DEMO_EMAIL || !DEMO_PASSWORD) {
  console.error('DEMO_EMAIL and DEMO_PASSWORD must be set (see .env.example).');
  process.exit(1);
}

try {
  const login = await fetch(`${baseUrl}/login`, {
    method: 'POST',
    body: new URLSearchParams({ email: DEMO_EMAIL, password: DEMO_PASSWORD }),
    redirect: 'manual',
  });
  const cookie = login.headers.getSetCookie().map((header) => header.split(';')[0]).join('; ');
  if (login.status !== 303 || !cookie) throw new Error(`Sign-in failed (HTTP ${login.status}). Check DEMO_EMAIL / DEMO_PASSWORD.`);

  const response = await fetch(`${baseUrl}/api/dev/reset`, { method: 'POST', headers: { cookie } });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error ?? `Reset failed (HTTP ${response.status})`);
  console.log(`Reset ${baseUrl}: ${body.clients} clients, ${body.invoices} invoices.`);
} catch (error) {
  if (error.cause?.code === 'ECONNREFUSED') {
    console.error(`No server at ${baseUrl}. Start it with \`npm run dev\` first.`);
  } else {
    console.error(error.message);
  }
  process.exit(1);
}
