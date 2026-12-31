import { describe, expect, it } from 'vitest';
import { renderEmail, type EmailContent } from './emailLayout';

const content: EmailContent = {
  preview: 'Preview <b>',
  header: { file: 'header.jpg', title: 'Title <b>' },
  greeting: 'Greeting <b>',
  text: 'Text <b>',
  highlight: { title: 'Box <b>', text: 'Reward <b>' },
  button: { label: 'Button <b>', url: 'https://game.test/go?a=1&b="2"' },
  note: 'Note <b>',
  footer: 'Footer <b>',
};

describe('renderEmail', () => {
  it('escapes every text in the HTML', () => {
    const { html } = renderEmail(content, 'https://game.test');

    for (const word of ['Preview', 'Title', 'Greeting', 'Text', 'Box', 'Reward', 'Button', 'Note', 'Footer']) {
      expect(html).toContain(`${word} &lt;b&gt;`);
    }
    expect(html).not.toContain('<b>');
    expect(html).toContain('href="https://game.test/go?a=1&amp;b=&quot;2&quot;"');
  });

  it('keeps the plain text as it is', () => {
    const { text } = renderEmail(content, 'https://game.test');

    expect(text).toBe([
      'Title <b>',
      'Greeting <b>',
      'Text <b>',
      'Box <b>\nReward <b>',
      'Button <b>:\nhttps://game.test/go?a=1&b="2"',
      'Note <b>',
      'Footer <b>',
    ].join('\n\n'));
  });

  it('leaves the box out when there is nothing to highlight', () => {
    const { html, text } = renderEmail({ ...content, highlight: undefined }, 'https://game.test');

    expect(html).not.toContain('Box');
    expect(html).not.toContain('undefined');
    expect(text).not.toContain('Box');
    expect(text).not.toContain('undefined');
  });

  it('takes the picture and the fonts from the website, and names the picture for readers who block it', () => {
    const { html } = renderEmail(content, 'https://game.test');

    expect(html).toContain('src="https://game.test/email/header.jpg" width="560" alt="Title &lt;b&gt;"');
    expect(html).toContain("src:url('https://game.test/email/crimson-text-400.woff2')");
    expect(html).toContain("src:url('https://game.test/email/crimson-text-600.woff2')");
  });
});
