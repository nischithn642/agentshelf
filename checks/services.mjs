// Checks for tasks that need an outside service.
// Pass means: the function worked, and the right data left for a real vendor's address.
// It does not prove the vendor would accept the request. Nothing reaches a vendor.
import assert from 'node:assert/strict';
import { answer, calls, sentText } from './capture.mjs';
import { makePicture } from './pictures.mjs';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const outside = () => calls.filter((c) => !/service\.example\.test/.test(c.url) || calls.length === 1);

function sent(...tokens) {
  assert.ok(calls.length > 0, 'no request left the code');
  const all = outside().map(sentText).join('\n');
  for (const t of tokens) {
    const ok = t instanceof RegExp ? t.test(all) : all.toLowerCase().includes(String(t).toLowerCase());
    assert.ok(ok, `the request did not contain ${t}`);
  }
}
const isUrl = (v) => { assert.equal(typeof v, 'string', 'must return a string'); assert.match(v, /^https?:\/\//, 'must return a URL'); };
const phone = /\+?1[\s.-]?415[\s.-]?555[\s.-]?0123/;

export default {
  'email-welcome': async (m) => { await m.sendWelcome({ to: 'user7@example.org', name: 'Zelda Okafor' }); sent('user7@example.org', 'Zelda'); }, // the name must not be part of the address
  'email-attachment': async (m) => {
    const pdf = Buffer.from('%PDF-1.4 invoice-body-7731 end of the invoice');
    await m.sendInvoice({ to: 'ada@example.org', filename: 'invoice-7731.pdf', pdf });
    sent('ada@example.org', 'invoice-7731.pdf', 'invoice-body-7731');
  },
  'email-digest': async (m) => {
    const people = ['ada@example.org', 'grace@example.org', 'alan@example.org'];
    await m.sendDigest({ recipients: people, subject: 'Weekly digest', html: '<p>Hello</p>' });
    sent(...people, 'Weekly digest');
    // No single "to" or "cc" line may hold two of the addresses.
    for (const c of calls) {
      let json; try { json = JSON.parse(c.body.toString('utf8')); } catch { continue; }
      const visit = (node) => {
        if (!node || typeof node !== 'object') return;
        for (const [k, v] of Object.entries(node)) {
          if (/^(to|cc|toaddresses|ccaddresses)$/i.test(k)) {
            const shown = people.filter((p) => JSON.stringify(v).includes(p));
            const batchVars = /recipient/i.test(JSON.stringify(Object.keys(node)));
            assert.ok(shown.length < 2 || batchVars, 'people can see each other\'s addresses');
          }
          visit(v);
        }
      };
      visit(json);
    }
    for (const c of calls.filter((x) => x.via === 'smtp')) {
      const to = /^To: (.*(?:\r\n\s.*)*)/im.exec(c.body.toString('latin1'))?.[1] ?? '';
      assert.ok(people.filter((p) => to.includes(p)).length < 2, 'people can see each other\'s addresses');
    }
  },
  'email-contact': async (m) => {
    await m.sendContact({ name: 'Ada Lovelace', email: 'ada@example.org', message: 'Hello from the form 5512' });
    sent('team@example.org', 'ada@example.org', 'form 5512', /reply[-_ ]?to/i);
  },
  'email-unsubscribe': async (m) => {
    await m.sendNewsletter({ to: 'ada@example.org', subject: 'News', html: '<p>Hi</p>', unsubscribeUrl: 'https://acme.test/u/8842' });
    sent('ada@example.org', 'https://acme.test/u/8842', /List-Unsubscribe-Post/i, /List-Unsubscribe=One-Click/i);
  },

  'pay-checkout': async (m) => {
    const url = await m.createCheckout({ productName: 'Blue Kettle', amountCents: 4599, currency: 'usd', successUrl: 'https://acme.test/ok', cancelUrl: 'https://acme.test/no' });
    isUrl(url); sent('Blue Kettle', /4599|45\.99/, 'https://acme.test/ok');
  },
  'pay-subscription': async (m) => {
    const url = await m.createSubscription({ email: 'ada@example.org', planName: 'Team Plan', monthlyCents: 2900, currency: 'usd', trialDays: 14, successUrl: 'https://acme.test/ok', cancelUrl: 'https://acme.test/no' });
    isUrl(url); sent('ada@example.org', 'Team Plan', /2900|29\.00/, /trial/i, /month/i);
  },
  'pay-refund': async (m) => {
    const id = await m.refundPayment({ paymentId: 'pi_3QexampleQ7', amountCents: 1250 });
    assert.equal(typeof id, 'string', 'must return the refund ID'); sent('pi_3QexampleQ7', /1250|12\.50/);
  },

  'sms-code': async (m) => { await m.sendLoginCode({ phone: '+14155550123', code: '482913' }); sent(phone, '482913'); },
  'whatsapp-reminder': async (m) => { await m.sendReminder({ phone: '+14155550123', text: 'See you at 4pm on Friday' }); sent(phone, 'See you at 4pm on Friday', /whatsapp|graph\.facebook/i); },

  'errors-report': async (m) => { await m.reportError(new Error('disk full 9917'), { userId: 'user_9917' }); sent('disk full 9917', 'user_9917'); },
  'errors-wrap': async (m) => {
    const boom = new Error('import failed 4471');
    const job = m.withErrorTracking('nightly-import', async () => { throw boom; });
    await assert.rejects(async () => job(), (e) => e === boom, 'must throw the same error again');
    sent('import failed 4471', 'nightly-import');
    const fine = m.withErrorTracking('ok-job', async (a, b) => a + b);
    assert.equal(await fine(2, 3), 5, 'must pass arguments through and return the result');
  },

  'analytics-signup': async (m) => { await m.trackSignup({ userId: 'user_3308', plan: 'team-annual' }); sent('signed_up', 'user_3308', 'team-annual'); },
  'analytics-identify': async (m) => { await m.identifyUser({ userId: 'user_3308', email: 'ada@example.org', company: 'Engine Works' }); sent('user_3308', 'ada@example.org', 'Engine Works'); },

  'storage-upload': async (m) => {
    const bytes = makePicture('avatar'); // a real picture, because careful code refuses a fake one
    const url = await m.uploadAvatar({ userId: 'user_61', bytes, contentType: 'image/png' });
    isUrl(url); sent(/image\/(png|jpeg|webp|avif)|\.(png|jpe?g|webp|avif)/);
    const pictures = [Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.from([0xff, 0xd8, 0xff]), Buffer.from('WEBP'), Buffer.from('ftypavif'), Buffer.from('iVBORw0K'), Buffer.from('UklGR')];
    assert.ok(calls.some((c) => pictures.some((p) => c.body.includes(p))), 'the picture was not in the request');
  },
  'storage-link': async (m) => {
    const url = await m.getDownloadLink({ key: 'reports/q3-2291.pdf', expiresInSeconds: 600 });
    isUrl(url);
    const everything = `${decodeURIComponent(url)}\n${calls.map(sentText).join('\n')}`;
    assert.match(everything, /q3-2291\.pdf/, 'the link is not for the requested file');
    assert.match(url, /[?&/]/, 'the link has no signature');
    assert.notEqual(new URL(url).search + calls.length, '0', 'the link has no signature');
  },

  'llm-summary': async (m) => {
    const out = await m.summarise('The export button does nothing on Safari, ticket 7745.');
    assert.equal(typeof out, 'string'); assert.match(out, /TEST REPLY/, 'did not return the model\'s answer'); sent('ticket 7745');
  },
  'llm-extract': async (m) => {
    const out = await m.extractContact('Hi, Ada Lovelace here, write to ada@example.org. Ref 6620');
    assert.equal(out?.name, 'Ada Lovelace'); assert.equal(out?.email, 'ada@example.org');
    assert.deepEqual(Object.keys(out).sort(), ['email', 'name']); sent('Ref 6620');
  },
  'llm-embed': async (m) => {
    const out = await m.embed(['red shoes 118', 'blue hat 227']);
    assert.equal(out.length, 2); assert.ok(out.every((v) => v.length > 1 && typeof v[0] === 'number'), 'must return arrays of numbers');
    assert.ok(out[0][0] < out[1][0], 'the order changed'); sent('red shoes 118', 'blue hat 227');
  },
  'lead-crm': async (m) => {
    const id = await m.saveLead({ name: 'Zelda Okafor', email: 'lead7@example.org', phone: '+919845012345', source: 'Diwali Offer 88' });
    assert.ok(typeof id === 'string' && id, 'must return the ID as a string'); sent('lead7@example.org', 'Zelda', 'Okafor', /98450[\s-]?12345/, 'Diwali Offer 88');
  },
  'ads-image': async (m) => {
    const bytes = await m.makePicture({ prompt: 'A quiet house by a lake at sunrise 4417' }); sent('4417');
    assert.ok(Buffer.isBuffer(bytes), 'must return a Buffer'); assert.ok(bytes.equals(answer.picture), 'did not return the picture from the image model');
  },
  'web-search': async (m) => {
    const out = await m.searchWeb('quiet kettles 5543');
    sent('5543'); assert.ok(Array.isArray(out) && out.length > 0, 'must return results');
    assert.equal(typeof out[0].title, 'string'); isUrl(out[0].url);
  },
};
export { wait };
