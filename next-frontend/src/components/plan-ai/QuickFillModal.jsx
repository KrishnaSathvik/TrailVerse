'use client';

import React, { useState } from 'react';
import {
  X, MapPin, Calendar, Users, ChevronDown,
  ArrowRight, ArrowLeft, Tent, Home
} from '@components/icons';
import { touchFormField } from '@/lib/formDataProvenance';
import { nationalParkOptions } from '@/lib/nationalParkOptions';

const INTEREST_COLORS = {
  photography: 'var(--icon-discovery)',
  camping: 'var(--icon-stop-camp)',
  'scenic-drives': 'var(--icon-travel)',
  'water-activities': 'var(--icon-water)',
  stargazing: 'var(--icon-discovery)',
  history: 'var(--icon-event)',
};

const QuickFillModal = ({
  isOpen,
  onClose,
  formData,
  setFormData,
  allParks,
  parksLoading,
  interests,
  toggleInterest,
  onApply
}) => {
  const [step, setStep] = useState(1);
  const totalSteps = 4;

  if (!isOpen) return null;

  const parkOptions = nationalParkOptions(allParks);

  const handleNext = () => {
    if (step < totalSteps) {
      setStep(step + 1);
    } else {
      handleApply();
    }
  };

  const handleBack = () => {
    if (step > 1) {
      setStep(step - 1);
    }
  };

  const handleApply = () => {
    onApply(formData);
    setStep(1);
  };

  const handleClose = () => {
    setStep(1);
    onClose();
  };

  return (
    <div
      className="trailie-modal trailie-modal--sheet animate-fade-in"
      onClick={handleClose}
    >

      {/* Modal */}
      <div
        className="trailie-modal__card !max-w-2xl overflow-hidden animate-scale-up"
        role="dialog"
        aria-modal="true"
        aria-label="Add trip details"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="px-5 pt-5 sm:px-8 sm:pt-8"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[0.9375rem] text-[var(--text-tertiary)]">Plan My Trip</p>
              <h2 className="tv-h3 mt-1">
                Add trip details fast
              </h2>
              <p className="mt-1 text-base leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                Fill in the trip basics once, then continue planning in chat.
              </p>
            </div>

            <button
              type="button"
              onClick={handleClose}
              className="trailie-icon-btn"
              aria-label="Close"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="mt-5">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
                Step {step} of {totalSteps}
              </span>
              <span className="text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
                {Math.round((step / totalSteps) * 100)}%
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full" style={{ backgroundColor: 'var(--surface-hover)' }}>
              <div
                className="h-full bg-[var(--accent-green)] transition-all duration-500"
                style={{ width: `${(step / totalSteps) * 100}%` }}
              />
            </div>
          </div>
        </div>

        <div
          className="trailie-modal__body px-5 py-6 sm:px-8 sm:py-7"
          style={{ backgroundColor: 'var(--bg-primary)' }}
        >
        {/* Step 1: Park selector */}
        {step === 1 && (
          <div className="space-y-6">
            <div>
              <h3 className="tv-h3 mb-1">
                Where do you want to go?
              </h3>
              <p style={{ color: 'var(--text-secondary)' }}>
                Choose a national park to explore
              </p>
            </div>

            <div>
              <label className="block text-sm font-medium mb-2"
                style={{ color: 'var(--text-secondary)' }}
              >
                Select National Park
              </label>
              <div className="relative">
                <MapPin className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5"
                  style={{ color: 'var(--icon-nature)' }} aria-hidden="true"
                />
                <select
                  value={formData.parkCode}
                  onChange={(e) => {
                    const parkCode = parkOptions.find(option => option.value === e.target.value)?.parkCode || '';
                    const selectedPark = allParks?.find(p => p.parkCode === parkCode);
                    setFormData(touchFormField(formData, {
                      parkCode,
                      coordinates: selectedPark ? {
                        lat: parseFloat(selectedPark.latitude),
                        lon: parseFloat(selectedPark.longitude)
                      } : null
                    }));
                  }}
                  disabled={parksLoading}
                  className="trailie-field !pl-12 !pr-10 cursor-pointer appearance-none disabled:opacity-50"
                >
                  <option value="">
                    {parksLoading ? 'Loading national parks...' : 'Choose a national park...'}
                  </option>
                  {parkOptions.map(option => (
                    <option key={option.value} value={option.value}>
                      {option.name}
                    </option>
                  ))}
                </select>
                <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 h-5 w-5 pointer-events-none"
                  style={{ color: 'var(--text-tertiary)' }}
                />
              </div>
            </div>
          </div>
        )}

        {/* Step 2: Dates & Group Size */}
        {step === 2 && (
          <div className="space-y-6">
            <div>
              <h3 className="tv-h3 mb-1">
                When are you traveling?
              </h3>
              <p style={{ color: 'var(--text-secondary)' }}>
                Select your travel dates
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium mb-2"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Start Date
                </label>
                <div className="relative">
                  <Calendar className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5"
                    style={{ color: 'var(--icon-event)' }} aria-hidden="true"
                  />
                  <input
                    type="date"
                    value={formData.startDate}
                    onChange={(e) => setFormData(touchFormField(formData, { startDate: e.target.value }))}
                    min={new Date().toISOString().split('T')[0]}
                    className="trailie-field !pl-12"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium mb-2"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  End Date
                </label>
                <div className="relative">
                  <Calendar className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5"
                    style={{ color: 'var(--icon-event)' }} aria-hidden="true"
                  />
                  <input
                    type="date"
                    value={formData.endDate}
                    onChange={(e) => setFormData(touchFormField(formData, { endDate: e.target.value }))}
                    min={formData.startDate || new Date().toISOString().split('T')[0]}
                    className="trailie-field !pl-12"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium mb-2"
                style={{ color: 'var(--text-secondary)' }}
              >
                Group Size
              </label>
              <div className="relative">
                <Users className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5"
                  style={{ color: 'var(--icon-discovery)' }} aria-hidden="true"
                />
                <input
                  type="number"
                  value={formData.groupSize || ''}
                  onChange={(e) => {
                    const value = parseInt(e.target.value) || 1;
                    setFormData(touchFormField(formData, { groupSize: value }));
                  }}
                  min="1"
                  max="20"
                  className="trailie-field !pl-12"
                />
              </div>
            </div>
          </div>
        )}

        {/* Step 3: Interests */}
        {step === 3 && (
          <div className="space-y-6">
            <div>
              <h3 className="tv-h3 mb-1">
                What are you interested in?
              </h3>
              <p style={{ color: 'var(--text-secondary)' }}>
                Select all activities you&apos;d like to do
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {interests.map((interest) => {
                const isSelected = formData.interests.includes(interest.id);
                const Icon = interest.icon;
                return (
                  <button
                    key={interest.id}
                    type="button"
                    onClick={() => toggleInterest(interest.id)}
                    aria-pressed={isSelected}
                    className="trailie-choice flex-col !px-3 !py-4"
                  >
                    <div className="h-8 w-8 flex items-center justify-center">
                      {Icon ? <Icon className="h-6 w-6" style={isSelected ? undefined : { color: INTEREST_COLORS[interest.id] || 'var(--icon-nature)' }} aria-hidden="true" /> : null}
                    </div>
                    <span>{interest.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Step 4: Budget, Fitness, Accommodation */}
        {step === 4 && (
          <div className="space-y-6">
            <div>
              <h3 className="tv-h3 mb-1">
                Final preferences
              </h3>
              <p style={{ color: 'var(--text-secondary)' }}>
                Tell us about your budget and fitness level
              </p>
            </div>

            <div>
              <label className="block text-sm font-medium mb-3"
                style={{ color: 'var(--text-secondary)' }}
              >
                Budget Level
              </label>
              <div className="grid grid-cols-3 gap-3">
                {['budget', 'moderate', 'luxury'].map((level) => {
                  const isSelected = formData.budget === level;
                  return (
                    <button
                      key={level}
                      type="button"
                      onClick={() => setFormData(touchFormField(formData, { budget: level }))}
                      aria-pressed={isSelected}
                      className="trailie-choice"
                    >
                      {level.charAt(0).toUpperCase() + level.slice(1)}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium mb-3"
                style={{ color: 'var(--text-secondary)' }}
              >
                Fitness Level
              </label>
              <div className="grid grid-cols-3 gap-3">
                {['easy', 'moderate', 'strenuous'].map((level) => {
                  const isSelected = formData.fitnessLevel === level;
                  return (
                    <button
                      key={level}
                      type="button"
                      onClick={() => setFormData(touchFormField(formData, { fitnessLevel: level }))}
                      aria-pressed={isSelected}
                      className="trailie-choice"
                    >
                      {level.charAt(0).toUpperCase() + level.slice(1)}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium mb-3"
                style={{ color: 'var(--text-secondary)' }}
              >
                Accommodation
              </label>
              <div className="grid grid-cols-2 gap-3">
                {['camping', 'lodging'].map((type) => {
                  const isSelected = formData.accommodation === type;
                  const AccomIcon = type === 'camping' ? Tent : Home;
                  return (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setFormData(touchFormField(formData, { accommodation: type }))}
                      aria-pressed={isSelected}
                      className="trailie-choice"
                    >
                      <AccomIcon className="h-4 w-4" style={isSelected ? undefined : { color: type === 'camping' ? 'var(--icon-stop-camp)' : 'var(--icon-stop-lodging)' }} aria-hidden="true" />
                      {type.charAt(0).toUpperCase() + type.slice(1)}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
        </div>

        {/* Phones: Back and Next share a row, with the main action full width under them */}
        <div className="trailie-modal__foot">
          {step > 1 && (
            <button type="button" onClick={handleBack} className="tv-btn">
              <ArrowLeft className="h-5 w-5" aria-hidden="true" />
              Back
            </button>
          )}
          {step < totalSteps && (
            <button type="button" onClick={handleNext} className="tv-btn trailie-modal__next">
              Next
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </button>
          )}
          <button type="button" onClick={handleApply} className="tv-btn tv-btn--go trailie-modal__apply">
            Add to message
          </button>
        </div>
      </div>
    </div>
  );
};

export default QuickFillModal;
