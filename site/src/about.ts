/** Plain words for readers who do not write code. */
export const JOB_WORDS: Record<string, string> = {
  Email: 'Send emails', Payments: 'Take payments', Messaging: 'Send texts and WhatsApp messages', 'Error tracking': 'Know when the app breaks',
  'Product analytics': 'See how people use the app', 'File storage': 'Store files', 'AI models': 'Use an AI model', 'Web search': 'Search the web',
  Validation: 'Check what people type in', Dates: 'Work with dates', PDF: 'Make and read PDFs', Spreadsheets: 'Read and write spreadsheets', Images: 'Edit images',
  HTML: 'Read and clean web pages', 'Local data': 'Keep and search data', 'Web server': 'Answer requests and live chat', 'Sign-in': 'Sign people in',
  'Background work': 'Run work in the background', Text: 'Format and compare text',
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
  'Own code': 'The AI wrote it, with no ready-made package', 'Left open': 'The code names no company, a setting decides',
};

/** Other words that people may search for. They are not shown on the page. */
export const SEARCH_WORDS: Record<string, string> = {
  Email: 'mail newsletter', Payments: 'billing card checkout money', Messaging: 'sms phone chat', 'Error tracking': 'bugs crash monitoring logs',
  'Product analytics': 'tracking events metrics', 'File storage': 'upload bucket cloud', 'AI models': 'llm gpt gemini claude', Validation: 'form schema',
  Dates: 'calendar time zone', Spreadsheets: 'excel csv xlsx', Images: 'photo picture', HTML: 'website scrape', 'Local data': 'database sql',
  'Web server': 'api backend websocket', 'Sign-in': 'login log in auth password', 'Background work': 'queue cron jobs', Text: 'markdown diff',
};
