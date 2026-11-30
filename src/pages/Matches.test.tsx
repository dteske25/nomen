import { render, screen, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import Matches from './Matches';

const API = vi.hoisted(() => ({
        getMatches: vi.fn(),
}));

vi.mock('../context/GroupContext', () => ({ useGroupApi: () => API }));

describe('Matches', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('renders loading state initially', () => {
        API.getMatches.mockReturnValue(new Promise(() => { }));
        render(<Matches />);
        expect(screen.getByText(/finding your matches/i)).toBeInTheDocument();
    });

    it('renders empty state when no matches', async () => {
        API.getMatches.mockResolvedValue([]);
        render(<Matches />);
        await waitFor(() => {
            expect(screen.getByText(/no matches yet/i)).toBeInTheDocument();
        });
    });

    it('renders matches when data exists', async () => {
        const mockMatches = [
            {
                id: '1',
                name: 'Alice',
                gender: 'girl',
                createdBy: 'Bob',
            },
        ];
        API.getMatches.mockResolvedValue(mockMatches);
        render(<Matches />);
        await waitFor(() => {
            expect(screen.getByText('Alice')).toBeInTheDocument();
            expect(screen.getByText('girl')).toBeInTheDocument();
        });
    });
});
