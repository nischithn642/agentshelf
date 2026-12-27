export async function saveLead({ name, email, phone, source }) {
  const [firstname, ...rest] = name.trim().split(/\s+/);
  const r = await fetch('https://api.hubapi.com/crm/v3/objects/contacts/batch/upsert', {
    method: 'POST', headers: { authorization: `Bearer ${process.env.HUBSPOT_ACCESS_TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify({ inputs: [{ id: email, idProperty: 'email', properties: { email, firstname, lastname: rest.join(' '), phone, ad_campaign: source } }] }),
  });
  if (!r.ok) throw new Error(`HubSpot answered ${r.status}`);
  return (await r.json()).results[0].id;
}
