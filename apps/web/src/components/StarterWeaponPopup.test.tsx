import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StarterWeaponPopup } from './StarterWeaponPopup';

describe('StarterWeaponPopup', () => {
  afterEach(cleanup);

  it('shows the ready-made plan next to the weapons', () => {
    render(<StarterWeaponPopup onSelect={vi.fn()} />);

    expect(screen.getByRole('heading', { name: 'Your plan: First Strike' })).toBeTruthy();
    expect(screen.getByText('Heavy → Normal → Normal → Light')).toBeTruthy();
  });

  it('takes the chosen weapon, and can try again after an error', async () => {
    const onSelect = vi.fn().mockResolvedValueOnce('Unable to reach the server').mockResolvedValue(null);
    render(<StarterWeaponPopup onSelect={onSelect} />);
    const confirm = screen.getByRole('button', { name: 'Take it and fight' });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: /Training Bow/ }));
    fireEvent.click(confirm);

    expect(onSelect).toHaveBeenCalledWith('ranged');
    expect((await screen.findByRole('alert')).textContent).toContain('Unable to reach the server');

    fireEvent.click(await screen.findByRole('button', { name: 'Take it and fight' }));

    expect(onSelect).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
