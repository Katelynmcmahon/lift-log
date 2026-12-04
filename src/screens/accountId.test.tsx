import { render, screen, fireEvent } from '@testing-library/react';
import { vi } from 'vitest';

const snap = vi.hoisted(() => ({
  value: { enabled: true, authReady: true, email: 'me@example.com', uid: 'abc123UID', signedIn: true, status: 'Synced' } as Record<string, unknown>
}));
vi.mock('../sync', () => ({
  sync: { syncNow: vi.fn(), signOut: vi.fn() },
  useSync: () => snap.value
}));

import { BackupTab } from './BackupTab';

describe('Account ID on the Sync tab', () => {
  it('shows the account id and copies it', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<BackupTab />);
    expect(screen.getByText('abc123UID')).toBeTruthy();
    fireEvent.click(screen.getByText('Copy'));
    expect(writeText).toHaveBeenCalledWith('abc123UID');
  });

  it('shows nothing when signed out', () => {
    snap.value = { ...snap.value, signedIn: false, uid: null };
    render(<BackupTab />);
    expect(screen.queryByText('abc123UID')).toBeNull();
    expect(screen.queryByText('Copy')).toBeNull();
  });
});
