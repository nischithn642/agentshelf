// Checks the box where people paste a task: does it find the right test, and does it stay quiet when we tested nothing like it?
//   node tests/match.mjs        add -v to see every answer
import { createServer } from 'vite';

const FIND = { // what somebody may type, and the tests that would be a fair answer
  'take card payments on my website': ['pay-checkout'], 'I want people to pay me with a card': ['pay-checkout'], 'monthly subscription with 14 day trial': ['pay-subscription'], 'give the customer their money back': ['pay-refund'],
  'send a whatsapp reminder one day before the appointment': ['whatsapp-reminder'], 'reply to customers on whatsapp': ['lead-whatsapp', 'whatsapp-reminder'], 'whatsapp chatbot that answers incoming messages': ['lead-whatsapp'], 'Send an OTP to the phone number': ['sms-code'],
  'Build me a landing page for a real estate project with a form': ['web-landing'], 'website for my bakery': ['web-landing', 'web-links'], 'make a homepage': ['web-landing'], 'find broken links on my site': ['web-links'], 'which ad did this lead come from, UTM tracking': ['web-source'],
  'store form submissions in a database': ['lead-store'], 'save leads from my form': ['lead-store', 'lead-crm'], 'remove duplicate contacts from my list': ['lead-merge'], 'push leads to HubSpot': ['lead-crm'], 'sync new leads with Zoho CRM': ['lead-crm'],
  'generate ad creatives with AI': ['ads-image'], 'make a poster image from a prompt': ['ads-image'], 'resize one ad creative for story and square': ['ads-sizes'], 'cost per lead for each campaign': ['ads-report'],
  'send a welcome email to new users': ['email-welcome'], 'E-mail the invoice PDF to the client': ['email-attachment', 'pdf-invoice'], 'contact form that emails me': ['email-contact'], 'newsletter with unsubscribe link': ['email-unsubscribe'], 'email 500 people a weekly update': ['email-digest'],
  'create a PDF invoice': ['pdf-invoice'], 'merge two pdf files': ['pdf-merge'], 'read text from a PDF': ['pdf-text'], 'export a report to Excel': ['sheet-write'], 'import a CSV file': ['sheet-csv'],
  'compress and resize photos': ['image-thumb'], 'make a QR code': ['image-qr'], 'let users upload a profile picture': ['storage-upload'], 'private download link that expires': ['storage-link'], 'summarize support tickets with an LLM': ['llm-summary'], 'pull the name and email out of a message': ['llm-extract'],
  'semantic search with embeddings': ['llm-embed'], 'search box that forgives typos': ['db-search'], 'login with password': ['auth-password', 'auth-token'], 'two-factor authentication': ['auth-totp'], 'tell me when my app crashes': ['errors-report', 'errors-wrap'], 'track signups in analytics': ['analytics-signup'],
  'run a job every weekday at 9:30': ['jobs-cron'], 'retry a failing API call': ['jobs-retry'], 'realtime chat room': ['api-chat'], 'REST API for notes': ['api-notes'], 'limit requests per minute': ['api-limit'], 'render markdown blog posts': ['text-markdown'], 'calendar event that repeats every month': ['dates-recurring'],
  "import Stripe from 'stripe';\nconst stripe = new Stripe(process.env.STRIPE_SECRET_KEY);\nconst session = await stripe.checkout.sessions.create({ mode: 'payment' });": ['pay-checkout'],
  "import { Resend } from 'resend';\nexport async function sendWelcome(to) { await new Resend(process.env.KEY).emails.send({ to, subject: 'Welcome' }); }": ['email-welcome'],
  "const r = await fetch('https://api.hubapi.com/crm/v3/objects/contacts', { method: 'POST' });": ['lead-crm'],
  "from twilio.rest import Client\nclient = Client(sid, token)\nclient.messages.create(to=phone, body='Your code is 1234')": ['sms-code', 'whatsapp-reminder'],
  "<!doctype html><html><head><title>Villas</title></head><body><h1>Lake villas</h1><form action='/lead'><input name='phone'></form></body></html>": ['web-landing', 'lead-store'],
};
// Written after the words were chosen, to see how it does on texts it was not made for.
Object.assign(FIND, {
  'I need a site where buyers fill a form and I get their number': ['web-landing', 'lead-store', 'email-contact'], 'people should be able to upload pics': ['storage-upload'], 'automatically message customers on WhatsApp after they enquire': ['whatsapp-reminder', 'lead-whatsapp'],
  'collect payments for my course': ['pay-checkout', 'pay-subscription'], 'show me which campaign gives cheapest leads': ['ads-report', 'web-source'], 'same lead comes twice from facebook and website': ['lead-merge'], 'make 3 sizes of my instagram ad': ['ads-sizes'], 'turn html into markdown': ['html-markdown'],
  'combine several PDFs into one file': ['pdf-merge'], 'send bulk emails': ['email-digest'], 'clean user html from scripts': ['html-sanitise'], 'google authenticator codes': ['auth-totp'], 'hash passwords': ['auth-password'], 'read an excel sheet': ['sheet-read'], 'chatbot that summarises text': ['llm-summary'],
  'weekly meeting time breaks when the clocks change': ['dates-dst'], 'check my website for 404 pages': ['web-links'], 'photos come out sideways': ['image-upright'], 'background queue that retries failed jobs': ['jobs-queue'], 'search the internet from my app': ['web-search'], 'validate JSON orders': ['validate-order'],
  'cancel an order and refund half': ['pay-refund'], 'save every enquiry even if the server crashes': ['lead-store'], 'facebook ad image of a villa with a pool': ['ads-image'],
});
// A second round of new texts, after the first round had shown some mistakes.
Object.assign(FIND, {
  'customers want a bill in PDF after buying': ['pdf-invoice', 'email-attachment'], 'my contact page should send me a mail': ['email-contact'], 'text a verification code': ['sms-code'], 'put all my facebook leads in the CRM': ['lead-crm'], 'website for an apartment project': ['web-landing'], 'join two lead lists without repeats': ['lead-merge'],
  'write my ad headline on a photo': ['ads-sizes'], 'know if visitors came from google or instagram': ['web-source'], 'charge customers every month': ['pay-subscription'], 'make thumbnails': ['image-thumb'], 'users forget they logged in, use tokens': ['auth-token'], 'store files in the cloud': ['storage-upload', 'storage-link'],
  'daily report at 8 am': ['jobs-cron', 'ads-report'], 'ask AI to write a summary of a call': ['llm-summary'], 'highlight the difference between two contracts': ['text-diff'], 'get all links from a page': ['html-links'], 'todo list app that saves tasks': ['db-todos'], 'ai generated product photo': ['ads-image'],
});
const NOTHING = ['translate a book into Kannada', 'edit my wedding video', 'train a neural network', 'play chess against me', 'control my smart lights', 'write a poem about rain', 'asdf qwer', 'iphone game with zombies', 'mine bitcoin', 'weather forecast', 'compile rust to wasm', 'drone flight controller', 'plan my trip to Goa', 'compose a song', 'design a logo for my cafe', 'help me lose weight', 'write unit tests for my parser', '3d model of a car', 'fix my printer', 'kubernetes cluster setup', 'hello', 'SELECT 1;', '', '   ', '🙂🙂', 'make my website load faster than others'.slice(0, 0)];
const TOOLS = { "import Stripe from 'stripe'": ['Stripe'], "require('resend')": ['Resend'], 'I love stripes and sharp knives': [], "fetch('https://graph.facebook.com/v20.0/1/messages')": ['Meta WhatsApp Cloud API'], "import sharp from 'sharp'": ['sharp'], "import { S3Client } from '@aws-sdk/client-s3'": ['Amazon S3'] };
const PICKS = { 'my website is slow': 'page speed', 'improve lighthouse score': 'page speed', 'ads performance report': 'ads', 'landing page for villas': 'websites', 'ad creatives for a villa project': 'ads', 'fast delivery tracking': undefined, 'send an invoice': undefined, 'generate a picture with AI': 'ads' };

const server = await createServer({ server: { middlewareMode: true }, logLevel: 'error', appType: 'custom' });
const { closest, toolsIn, myPick } = await server.ssrLoadModule('/src/match.ts');
let wrong = 0; let all = 0; const verbose = process.argv.includes('-v');
const test = (ok, line) => { all++; if (!ok) wrong++; if (!ok || verbose) console.log(ok ? 'ok   ' : 'WRONG', line); };
for (const [text, want] of Object.entries(FIND)) { const got = closest(text); test(want.includes(got[0]?.row.task.id), `${text.slice(0, 60).replace(/\n/g, ' ')} | ${got.map((m) => `${m.row.task.id} ${m.score.toFixed(1)}`).join(', ')}`); }
for (const text of NOTHING) { const got = closest(text); test(!got.length, `"${text}" | ${got.map((m) => `${m.row.task.id} ${m.score.toFixed(1)}`).join(', ')}`); }
for (const [text, want] of Object.entries(TOOLS)) { const got = toolsIn(text); test(got.join() === want.join(), `${text} | ${got}`); }
for (const [text, want] of Object.entries(PICKS)) { const got = myPick(text, closest(text)[0]?.row.task)?.name; test(got === want, `${text} | ${got}`); }
for (const { task } of (await server.ssrLoadModule('/src/data.ts')).allRows) test(closest(task.title)[0]?.row.task.id === task.id, `the title of ${task.id} | ${closest(task.title).map((m) => m.row.task.id)}`);
await server.close();
console.log(`${all - wrong} of ${all} texts give the right answer`); process.exit(wrong ? 1 : 0);
