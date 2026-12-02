import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import StopCard from '../StopCard';

const baseProps = {
  dayId: 'day-1',
  dragHandleProps: {},
  onRemove: vi.fn(),
  onUpdate: vi.fn(),
};

describe('StopCard schedule precision', () => {
  it('renders a bounded time window without formatting it as a clock time', () => {
    render(<StopCard {...baseProps} stop={{ id: 's1', name: 'Scenic walk', type: 'trail', startTime: '', timeWindow: 'Early morning · around 7–8 AM', duration: 60 }} />);
    expect(screen.getByText(/Early morning · around 7–8 AM/)).toBeInTheDocument();
    expect(screen.queryByText(/undefined/)).not.toBeInTheDocument();
  });

  it('preserves a justified exact operational time', () => {
    render(<StopCard {...baseProps} stop={{ id: 's2', name: 'Reserved shuttle', type: 'custom', startTime: '09:30', duration: 30 }} />);
    expect(screen.getByText(/9:30 AM/)).toBeInTheDocument();
  });
});

describe('StopCard measured drive time', () => {
  it('formats a fractional measured drive (seconds / 60) as whole minutes', () => {
    render(<StopCard {...baseProps} stop={{ id: 's3', name: 'Overlook', type: 'viewpoint', startTime: '', duration: 30, drivingTimeFromPreviousMin: 1523 / 60 }} />);
    expect(screen.getByText(/25 min drive/)).toBeInTheDocument();
    expect(screen.queryByText(/25\.38/)).not.toBeInTheDocument();
  });

  it('formats long drives in hours and minutes', () => {
    render(<StopCard {...baseProps} stop={{ id: 's4', name: 'Far valley', type: 'viewpoint', startTime: '', duration: 30, drivingTimeFromPreviousMin: 6720 / 60 }} />);
    expect(screen.getByText(/1 hr 52 min drive/)).toBeInTheDocument();
  });
});
