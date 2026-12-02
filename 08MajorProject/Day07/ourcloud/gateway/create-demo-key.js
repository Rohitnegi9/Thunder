// Creates the "aman-app" account (or logs in) and an upload key.
// Run with the gateway running:   node create-demo-key.js
const GATEWAY = 'http://localhost:3000';
const account = { email: 'aman@example.com', password: 'password123', cloudName: 'aman-app' };

const post = (path, body, token) => fetch(`${GATEWAY}${path}`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
  body: JSON.stringify(body),
});

await post('/accounts/signup', account);                       // fails harmlessly if it already exists
const { token } = await (await post('/accounts/login', account)).json();
const key = await (await post('/keys', { role: 'upload' }, token)).json();

console.log('Put these lines in aman-demo/.env:\n');
console.log('PORT=4000');
console.log(`GATEWAY_URL=${GATEWAY}`);
console.log(`CLOUD_NAME=${account.cloudName}`);
console.log(`API_KEY=${key.apiKey}`);
console.log(`API_SECRET=${key.apiSecret}`);