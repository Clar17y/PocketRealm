import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { JSDOM } from 'jsdom';
import { afterEach, describe, expect, it } from 'vitest';
import { BackendSwitch } from './BackendSwitch';

declare const jsdom: JSDOM;

afterEach(cleanup);

describe('BackendSwitch', () => {
  it('names the current backend and links to the same page on each of them', () => {
    jsdom.reconfigure({ url: 'https://rattle.pocketrealm.gg/game' });
    render(<BackendSwitch />);

    expect(screen.getByText('Backend: Rattle')).toBeTruthy();
    const links = screen.getAllByRole('link', { hidden: true });
    expect(links.map((link) => [link.textContent, link.getAttribute('href'), link.getAttribute('aria-current')])).toEqual([
      ['TypeScript', 'https://www.pocketrealm.gg/game', null],
      ['Rattle', 'https://rattle.pocketrealm.gg/game', 'true'],
      ['Blood', 'https://blood.pocketrealm.gg/game', null],
    ]);
  });

  it('stays open while the focus moves inside and closes when it leaves', () => {
    jsdom.reconfigure({ url: 'https://www.pocketrealm.gg/login' });
    render(<BackendSwitch />);
    const details = screen.getByRole<HTMLDetailsElement>('group');
    const summary = screen.getByText('Backend: TypeScript');
    const list = screen.getByRole('navigation');
    details.open = true;

    expect(list.getAttribute('tabindex')).toBe('-1');
    fireEvent.blur(summary, { relatedTarget: list });
    expect(details.open).toBe(true);

    fireEvent.blur(summary);
    expect(details.open).toBe(false);
  });

  it('renders nothing on any other host', () => {
    jsdom.reconfigure({ url: 'http://localhost:3002/game' });
    const { container } = render(<BackendSwitch />);

    expect(container.innerHTML).toBe('');
  });
});
