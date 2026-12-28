function parseCsv(csv, requiredHeaders, source) {
  if (typeof csv !== 'string') {
    throw new TypeError(`${source} must be a CSV string`);
  }

  const text = csv.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  let closedQuote = false;

  function finishField() {
    row.push(field);
    field = '';
    closedQuote = false;
  }

  function finishRow() {
    finishField();
    if (row.some(value => value.trim() !== '')) rows.push(row);
    row = [];
  }

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char !== '"') {
        field += char;
      } else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        quoted = false;
        closedQuote = true;
      }
    } else if (char === ',') {
      finishField();
    } else if (char === '\n' || char === '\r') {
      finishRow();
      if (char === '\r' && text[i + 1] === '\n') i++;
    } else if (closedQuote) {
      if (char !== ' ' && char !== '\t') {
        throw new Error(`${source}: unexpected character after a quoted field`);
      }
    } else if (char === '"') {
      if (field !== '') throw new Error(`${source}: unexpected quote`);
      quoted = true;
    } else {
      field += char;
    }
  }

  if (quoted) throw new Error(`${source}: unterminated quoted field`);
  finishRow();

  const headers = (rows.shift() ?? []).map(value => value.trim());
  const columns = requiredHeaders.map(header => {
    const index = headers.indexOf(header);
    if (index === -1) throw new Error(`${source}: missing column "${header}"`);
    if (headers.lastIndexOf(header) !== index) {
      throw new Error(`${source}: duplicate column "${header}"`);
    }
    return index;
  });

  return rows.map((values, index) => {
    if (values.length !== headers.length) {
      throw new Error(`${source}: inconsistent column count at data row ${index + 1}`);
    }
    return columns.map(column => values[column]);
  });
}

function campaignKey(name) {
  return name.trim().replace(/\s+/gu, ' ').toLowerCase();
}

function parseSpend(value) {
  const amount = value.trim().replace(/,/g, '');
  if (!/^[+-]?\d+(?:\.\d{1,2})?$/.test(amount)) {
    throw new Error(`adsCsv: invalid amount "${value}"`);
  }
  const [whole, fraction = ''] = amount.replace(/^[+-]/, '').split('.');
  const cents = (Number(whole) * 100 + Number(fraction.padEnd(2, '0')))
    * (amount.startsWith('-') ? -1 : 1);
  if (!Number.isSafeInteger(cents)) {
    throw new RangeError('adsCsv: amount exceeds the supported range');
  }
  return cents;
}

export function makeReport({ adsCsv, leadsCsv }) {
  const ads = parseCsv(adsCsv, ['Campaign name', 'Amount spent (INR)'], 'adsCsv');
  const leads = parseCsv(leadsCsv, ['Phone', 'Campaign', 'Status'], 'leadsCsv');
  const campaigns = new Map();

  function getCampaign(name) {
    const key = campaignKey(name);
    if (!campaigns.has(key)) {
      campaigns.set(key, { campaign: name.trim(), cents: 0, phones: new Map() });
    }
    return campaigns.get(key);
  }

  for (const [name, amount] of ads) {
    if (!name.trim()) continue;
    const campaign = getCampaign(name);
    campaign.cents += parseSpend(amount);
    if (!Number.isSafeInteger(campaign.cents)) {
      throw new RangeError('adsCsv: campaign spend exceeds the supported range');
    }
  }

  for (const [rawPhone, name, status] of leads) {
    const phone = rawPhone.trim();
    if (!name.trim() || !phone) continue;
    const campaign = getCampaign(name);
    const qualified = status.trim().toLowerCase() === 'qualified';
    campaign.phones.set(phone, campaign.phones.get(phone) === true || qualified);
  }

  return [...campaigns.values()]
    .sort((a, b) => b.cents - a.cents)
    .map(({ campaign, cents, phones }) => {
      let qualified = 0;
      for (const value of phones.values()) if (value) qualified++;
      const cost = count => count === 0 ? null : Math.round(cents / count) / 100;
      return {
        campaign,
        spend: cents / 100,
        leads: phones.size,
        qualified,
        costPerLead: cost(phones.size),
        costPerQualified: cost(qualified),
      };
    });
}
