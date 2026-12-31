import { escapeHtml } from './sanitize';

/** Plain text everywhere: `renderEmail` does the escaping. */
export interface EmailContent {
  /** Shown next to the subject in the inbox, not in the email itself. */
  preview: string;
  /**
   * A picture from the website's `public/email` folder. The title is part of it,
   * because Gmail and Outlook load no fonts.
   */
  header: { file: string; title: string };
  greeting: string;
  text: string;
  /** A box between the text and the button. */
  highlight?: { title: string; text: string };
  button: { label: string; url: string };
  /** Small print below the button, such as how long the link works. */
  note: string;
  /** Why the reader gets this email, and what to do if it wasn't them. */
  footer: string;
}

// The website's colours from globals.css. Email programs know no CSS variables.
const COLORS = {
  background: '#0c0a08',
  surface: '#1e1c18',
  surfaceLight: '#2a2820',
  text: '#e8e8e0',
  muted: '#8a8878',
  gold: '#d4a84b',
  green: '#3d6b4a',
} as const;

// The website's font, then the most similar ones that computers and phones already have.
const FONT = "'Crimson Text','Palatino Linotype',Palatino,'Book Antiqua',Georgia,serif";
const TABLE = 'role="presentation" cellpadding="0" cellspacing="0" border="0"';

/** Tables and inline styles, because Outlook and Gmail ignore most of modern CSS. */
export function renderEmail(content: EmailContent, siteUrl: string): { html: string; text: string } {
  const { preview, header, greeting, text, highlight, button, note, footer } = content;
  const files = `${escapeHtml(siteUrl)}/email`;
  const fontFace = (weight: number) =>
    `@font-face{font-family:'Crimson Text';font-weight:${weight};src:url('${files}/crimson-text-${weight}.woff2') format('woff2');}`;

  const highlightHtml = highlight
    ? `<table ${TABLE} width="100%" style="margin:0 0 24px;"><tr><td align="center" bgcolor="${COLORS.surfaceLight}" style="padding:14px 20px;border:1px solid ${COLORS.gold};border-radius:8px;font-family:${FONT};font-size:17px;line-height:1.45;color:${COLORS.text};">
                <strong style="font-size:19px;color:${COLORS.gold};">${escapeHtml(highlight.title)}</strong><br>${escapeHtml(highlight.text)}
              </td></tr></table>`
    : '';

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="color-scheme" content="dark">
  <meta name="supported-color-schemes" content="dark">
  <title>${escapeHtml(header.title)}</title>
  <style>${fontFace(400)}${fontFace(600)}</style>
  <!--[if mso]><style>td,p,a{font-family:'Palatino Linotype',Georgia,serif !important;}</style><![endif]-->
</head>
<body style="margin:0;padding:0;background-color:${COLORS.background};">
  <div style="display:none;max-height:0;overflow:hidden;">${escapeHtml(preview)}${'&#847;&zwnj;&nbsp;'.repeat(80)}</div>
  <table ${TABLE} width="100%" bgcolor="${COLORS.background}">
    <tr>
      <td align="center" style="padding:24px 12px;">
        <!--[if mso]><table ${TABLE} width="560"><tr><td><![endif]-->
        <table ${TABLE} width="100%" style="max-width:560px;">
          <tr>
            <td align="center" bgcolor="${COLORS.surface}" style="border-radius:12px 12px 0 0;font-family:${FONT};font-size:28px;line-height:1.3;color:${COLORS.gold};">
              <img src="${files}/${escapeHtml(header.file)}" width="560" alt="${escapeHtml(header.title)}" style="display:block;width:100%;height:auto;border:0;border-radius:12px 12px 0 0;">
            </td>
          </tr>
          <tr>
            <td align="center" bgcolor="${COLORS.surface}" style="padding:12px 28px 32px;border-radius:0 0 12px 12px;font-family:${FONT};font-size:18px;line-height:1.5;color:${COLORS.text};word-break:break-word;">
              <p style="margin:0 0 8px;font-size:22px;font-weight:600;">${escapeHtml(greeting)}</p>
              <p style="margin:0 0 24px;">${escapeHtml(text)}</p>
              ${highlightHtml}
              <table ${TABLE} width="100%" style="margin:0 0 20px;"><tr><td align="center" bgcolor="${COLORS.green}" style="border-radius:8px;mso-padding-alt:14px 20px;">
                <a href="${escapeHtml(button.url)}" style="display:block;padding:14px 20px;font-family:${FONT};font-size:19px;font-weight:600;color:${COLORS.text};text-decoration:none;">${escapeHtml(button.label)}</a>
              </td></tr></table>
              <p style="margin:0;font-size:16px;color:${COLORS.muted};">${escapeHtml(note)}</p>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:16px 20px 0;font-family:${FONT};font-size:15px;line-height:1.45;color:${COLORS.muted};">
              ${escapeHtml(footer)}
            </td>
          </tr>
        </table>
        <!--[if mso]></td></tr></table><![endif]-->
      </td>
    </tr>
  </table>
</body>
</html>`;

  const plainText = [
    header.title,
    greeting,
    text,
    ...(highlight ? [`${highlight.title}\n${highlight.text}`] : []),
    `${button.label}:\n${button.url}`,
    note,
    footer,
  ].join('\n\n');

  return { html, text: plainText };
}
