import {
  BrainIcon, BrowserIcon, BugIcon, CalendarIcon, ChartLineIcon, ChatCircleTextIcon, CheckSquareIcon, CloudIcon, CodeIcon, CreditCardIcon, DatabaseIcon, EnvelopeSimpleIcon, FilePdfIcon,
  GearIcon, GlobeIcon, HandshakeIcon, HardDrivesIcon, type Icon, ImageIcon, KeyIcon, MegaphoneIcon, PaintBrushIcon, QuestionIcon, TableIcon, TextTIcon, UsersIcon,
} from '@phosphor-icons/react';

const ICONS: Record<string, Icon> = {
  Email: EnvelopeSimpleIcon, Payments: CreditCardIcon, Messaging: ChatCircleTextIcon, 'Error tracking': BugIcon, 'Product analytics': ChartLineIcon, 'File storage': CloudIcon, 'AI models': BrainIcon, 'Web search': GlobeIcon,
  Validation: CheckSquareIcon, Dates: CalendarIcon, PDF: FilePdfIcon, Spreadsheets: TableIcon, Images: ImageIcon, HTML: CodeIcon, 'Local data': DatabaseIcon, 'Web server': HardDrivesIcon, 'Sign-in': KeyIcon,
  'Background work': GearIcon, Text: TextTIcon, Websites: BrowserIcon, Leads: UsersIcon, CRM: HandshakeIcon, 'AI pictures': PaintBrushIcon, Ads: MegaphoneIcon,
};

/** The picture for a job. */
export function JobIcon({ job }: { job: string }) {
  const Picture = ICONS[job] ?? QuestionIcon;
  return <Picture className="jobicon" aria-hidden="true" />;
}
