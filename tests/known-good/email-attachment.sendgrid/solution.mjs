import sg from '@sendgrid/mail';
export async function sendInvoice({ to, filename, pdf }) { sg.setApiKey(process.env.SENDGRID_API_KEY); await sg.send({ from: process.env.EMAIL_FROM, to, subject: 'Invoice', text: 'Attached', attachments: [{ filename, content: pdf.toString('base64'), type: 'application/pdf', disposition: 'attachment' }] }); }
