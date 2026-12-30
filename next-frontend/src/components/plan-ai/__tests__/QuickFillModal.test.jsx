import React, { useState } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import parkSlugsData from '@/data/park-slugs.json';
import { createUntouchedFormData } from '@/lib/formDataProvenance';
import QuickFillModal from '../QuickFillModal';

const PARKS = parkSlugsData.map((park, index) => ({ ...park, latitude: String(30 + index / 100), longitude: '-110.5' }));

function openForm() {
  const onApply = vi.fn();
  function Form() {
    const [formData, setFormData] = useState(() => createUntouchedFormData({ parkCode: '', interests: [] }));
    return (
      <QuickFillModal
        isOpen
        onClose={() => {}}
        formData={formData}
        setFormData={setFormData}
        allParks={PARKS}
        parksLoading={false}
        interests={[]}
        toggleInterest={() => {}}
        onApply={onApply}
      />
    );
  }
  render(<Form />);
  return { onApply, select: screen.getByRole('combobox') };
}

const pick = (select, name) => {
  const option = within(select).getByRole('option', { name });
  fireEvent.change(select, { target: { value: option.value } });
};

describe('trip form park list', () => {
  afterEach(cleanup);

  test.each([
    ['Denali National Park & Preserve', 'dena'],
    ['Gates Of The Arctic National Park & Preserve', 'gaar'],
    ['Glacier Bay National Park & Preserve', 'glba'],
    ['Great Sand Dunes National Park & Preserve', 'grsa'],
    ['Katmai National Park & Preserve', 'katm'],
    ['Lake Clark National Park & Preserve', 'lacl'],
    ['New River Gorge National Park & Preserve', 'neri'],
    ['Wrangell - St Elias National Park & Preserve', 'wrst'],
    ['National Park of American Samoa', 'npsa'],
    ['Redwood National and State Parks', 'redw'],
    ['Sequoia & Kings Canyon National Parks', 'seki'],
    ['Kings Canyon & Sequoia National Parks', 'seki'],
  ])('%s can be picked and goes into the trip', (name, parkCode) => {
    const { onApply, select } = openForm();
    pick(select, name);
    fireEvent.click(screen.getByRole('button', { name: 'Add to message' }));
    const [data] = onApply.mock.calls[0];
    const park = PARKS.find((item) => item.parkCode === parkCode);
    expect(data).toMatchObject({
      parkCode,
      coordinates: { lat: parseFloat(park.latitude), lon: -110.5 },
      fieldProvenance: { parkCode: 'user' },
    });
    expect(select.value).toBe(parkCode);
  });

  test('going back to the empty choice clears the park', () => {
    const { onApply, select } = openForm();
    pick(select, 'Denali National Park & Preserve');
    fireEvent.change(select, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add to message' }));
    expect(onApply.mock.calls[0][0]).toMatchObject({ parkCode: '', coordinates: null });
  });
});
