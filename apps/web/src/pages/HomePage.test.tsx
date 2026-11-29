import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { HomePage } from './HomePage';

vi.mock('../auth', () => ({ useAuth: () => ({ user: null }) }));

describe('public CivicSignal home page', () => {
  it('explains the reporting workflow and offers citizen registration', () => {
    render(<MemoryRouter><HomePage/></MemoryRouter>);
    expect(screen.getByRole('heading', { name: /make public issues/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /start a report/i })).toHaveAttribute('href', '/register');
    expect(screen.getByRole('heading', { name: /stay accountable/i })).toBeInTheDocument();
  });
});
