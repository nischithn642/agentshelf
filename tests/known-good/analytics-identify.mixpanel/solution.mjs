import Mixpanel from 'mixpanel';
export async function identifyUser({ userId, email, company }) { const m = Mixpanel.init(process.env.MIXPANEL_TOKEN); await new Promise((ok, no) => m.people.set(userId, { $email: email, company }, (e) => (e ? no(e) : ok()))); }
