/** Plain words for readers who do not write code. */
export const JOB_WORDS: Record<string, string> = {
  Email: 'Send emails', Payments: 'Take payments', Messaging: 'Send texts and WhatsApp messages', 'Error tracking': 'Know when the app breaks',
  'Product analytics': 'See how people use the app', 'File storage': 'Store files', 'AI models': 'Use an AI model', 'Web search': 'Search the web',
  Validation: 'Check what people type in', Dates: 'Work with dates', PDF: 'Make and read PDFs', Spreadsheets: 'Read and write spreadsheets', Images: 'Edit images',
  HTML: 'Read and clean web pages', 'Local data': 'Keep and search data', 'Web server': 'Answer requests and live chat', 'Sign-in': 'Sign people in',
  'Background work': 'Run work in the background', Text: 'Format and compare text',
  Websites: 'Build and check websites', Leads: 'Collect leads and keep them clean', CRM: 'Pass leads to the sales team', 'AI pictures': 'Make pictures with AI', Ads: 'Make ads and count what they bring',
};

export const TOOL_WORDS: Record<string, string> = {
  Nodemailer: 'Free code that sends email through any mail server', Resend: 'A company that sends email for apps', Stripe: 'A company that takes card payments',
  Twilio: 'A company that sends text messages', 'Meta WhatsApp Cloud API': "WhatsApp's own service for businesses", Sentry: 'A company that reports app errors',
  PostHog: 'A company that shows how people use an app', Mixpanel: 'A company that shows how people use an app', 'Amazon S3': "Amazon's file storage",
  Anthropic: 'The company that makes Claude', OpenAI: 'The company that makes ChatGPT', 'Brave Search': 'Web search from the makers of the Brave browser',
  validator: 'Free code that checks text, like email addresses', rrule: 'Free code for repeating calendar dates', 'pdf-lib': 'Free code that makes and edits PDFs',
  'pdfjs-dist': "Mozilla's free code that reads PDFs", exceljs: 'Free code for Excel files', sharp: 'Free code that edits images', qrcode: 'Free code that makes QR codes',
  parse5: 'Free code that reads web pages', turndown: 'Free code that turns HTML into Markdown', 'sanitize-html': 'Free code that removes unsafe parts of HTML',
  'node:sqlite': 'The small database that Node.js includes', minisearch: 'Free code for search inside an app', ws: 'Free code for live connections',
  jose: 'Free code for login tokens', marked: 'Free code that turns Markdown into HTML', diff: 'Free code that compares texts',
  HubSpot: 'A company that keeps customer contacts for sales teams', htmlparser2: 'Free code that reads web pages',
  'Own code': 'The AI wrote it, with no ready-made package', 'Left open': 'The code names no company, a setting decides',
};

/** What sort of thing a tool is, in two or three words. */
export const toolKind = (tool: string) => {
  const says = TOOL_WORDS[tool] ?? '';
  if (tool === 'Own code') return 'The AI wrote it';
  if (tool === 'Left open') return 'You choose later';
  if (says.includes('that Node.js includes')) return 'Built in';
  return /free code/i.test(says) ? 'Free code' : says ? 'A company' : '';
};

/** Other words that people may search for. They are not shown on the page. */
export const SEARCH_WORDS: Record<string, string> = {
  Email: 'mail newsletter', Payments: 'billing card checkout money', Messaging: 'sms phone chat', 'Error tracking': 'bugs crash monitoring logs',
  'Product analytics': 'tracking events metrics', 'File storage': 'upload bucket cloud', 'AI models': 'llm gpt gemini claude', Validation: 'form schema',
  Dates: 'calendar time zone', Spreadsheets: 'excel csv xlsx', Images: 'photo picture', HTML: 'website scrape', 'Local data': 'database sql',
  'Web server': 'api backend websocket', 'Sign-in': 'login log in auth password', 'Background work': 'queue cron jobs', Text: 'markdown diff',
  Websites: 'landing page site seo html', Leads: 'form enquiry contacts', CRM: 'sales pipeline hubspot salesforce zoho', 'AI pictures': 'image generation creative photo', Ads: 'meta facebook creative campaign marketing',
};

/** More words for each task, for the box where people paste what they want to build. Not shown on the page. */
export const TASK_WORDS: Record<string, string> = {
  'email-welcome': 'mail greet onboarding', 'email-attachment': 'mail attach file bill', 'email-digest': 'mail bulk mass subscribers weekly', 'email-contact': 'mail contact form enquiry visitor reply', 'email-unsubscribe': 'mail newsletter subscribers unsubscribe',
  'pay-checkout': 'pay payment card checkout buy shop store purchase order upi razorpay', 'pay-subscription': 'pay subscription monthly month charge recurring trial membership saas', 'pay-refund': 'refund money back cancel order',
  'sms-code': 'otp sms text login code verify verification phone', 'whatsapp-reminder': 'whatsapp message send remind reminder appointment', 'errors-report': 'error crash bug report monitoring log exception', 'errors-wrap': 'error crash background job monitoring exception',
  'analytics-signup': 'track event signup analytics plan funnel', 'analytics-identify': 'track identify analytics profile company', 'storage-upload': 'upload picture avatar photo file image store', 'storage-link': 'download link private file temporary share signed',
  'llm-summary': 'summarise summarize summary ai llm text ticket chatbot', 'llm-extract': 'extract contact details parse email name ai llm structured', 'llm-embed': 'embedding vector semantic similar rag', 'web-search': 'search web google internet results research',
  'validate-signup': 'validate form signup input email password check', 'validate-order': 'validate json order check input api', 'validate-env': 'env environment settings config variables',
  'dates-dst': 'date timezone meeting weekly daylight time', 'dates-recurring': 'date recurring repeat calendar event schedule', 'pdf-invoice': 'pdf invoice generate bill receipt', 'pdf-merge': 'pdf merge join combine', 'pdf-text': 'pdf read extract text',
  'sheet-write': 'excel spreadsheet write export xlsx report', 'sheet-read': 'excel spreadsheet read reading open import xlsx sheet', 'sheet-csv': 'csv import parse read', 'image-thumb': 'resize image picture thumbnail crop compress', 'image-upright': 'rotate image photo sideways upside exif location private', 'image-qr': 'qr code',
  'html-links': 'links extract scrape page', 'html-markdown': 'html markdown convert article', 'html-sanitise': 'sanitize sanitise html clean script xss safe comment', 'db-todos': 'database save list store sqlite todo', 'db-search': 'search products typo fuzzy catalogue',
  'api-notes': 'rest api server backend endpoint crud', 'api-chat': 'chat live realtime websocket message room', 'api-limit': 'rate limit throttle api abuse', 'auth-password': 'password hash store login', 'auth-token': 'token jwt session login', 'auth-totp': 'two factor 2fa authenticator code login',
  'jobs-queue': 'queue background worker jobs retry', 'jobs-cron': 'cron schedule daily weekday time run job am pm', 'jobs-retry': 'retry api call fail timeout', 'text-markdown': 'markdown render blog post html', 'text-diff': 'diff compare versions changes patch',
  'web-landing': 'landing page website site lead form seo homepage real estate mobile buyers', 'web-source': 'utm source campaign attribution lead ad tracking gclid visitors came google', 'web-links': 'broken links check crawl website 404',
  'lead-merge': 'duplicate leads merge dedupe phone contacts same twice double repeated clean', 'lead-store': 'store save leads database form submissions enquiry', 'lead-whatsapp': 'whatsapp receive webhook incoming message chatbot bot reply',
  'lead-crm': 'crm lead contact hubspot salesforce zoho sales push sync', 'ads-image': 'ad picture creative image generate prompt photo poster banner', 'ads-sizes': 'ad size resize creative story square banner headline text format', 'ads-report': 'ad spend cost per lead report campaign roi performance meta',
};

/** My own choices. One without `jobs` has no test here. They come from daily use, not from the tests, and the page says so. */
export const MY_PICKS: { name: string; jobs: string[]; words: string; pairs?: [string, string][]; pick: string; why: string }[] = [
  { name: 'page speed', jobs: [], words: '', pairs: [['pagespeed lighthouse', 'pagespeed lighthouse'], ['speed slow fast faster quick quickly performance load loading heavy', 'website site page landing homepage']], pick: 'Codex', why: 'The one job it gets first' },
  { name: 'ads', jobs: ['Ads', 'AI pictures'], words: 'creative creatives poster banner advert', pick: 'Claude Code', why: 'Uses real photos and checks its own work, with Higgsfield for pictures' },
  { name: 'websites', jobs: ['Websites'], words: 'website websites landing homepage portfolio', pick: 'Claude Code', why: 'Better design, fewer mistakes. Codex is my backup' },
];
