import { describe, expect, it } from 'vitest';
import {
  measurementUnit,
  canonicalMeasurementValue,
  displayMeasurementValue,
  formatMeasurement,
  measurementStep,
  powerToWeightLabel,
} from './units';

describe('units', () => {
  describe('measurementUnit', () => {
    it('returns hp for power in metric', () => {
      expect(measurementUnit('power', 'metric')).toBe('PS');
    });

    it('returns hp for power in imperial', () => {
      expect(measurementUnit('power', 'imperial')).toBe('hp');
    });

    it('returns kg for weight in metric', () => {
      expect(measurementUnit('weight', 'metric')).toBe('kg');
    });

    it('returns lb for weight in imperial', () => {
      expect(measurementUnit('weight', 'imperial')).toBe('lb');
    });
  });

  describe('measurementStep', () => {
    it('returns a positive number for power metric', () => {
      expect(measurementStep('power', 'metric')).toBeGreaterThan(0);
    });

    it('returns a positive number for weight imperial', () => {
      expect(measurementStep('weight', 'imperial')).toBeGreaterThan(0);
    });
  });

  describe('displayMeasurementValue', () => {
    it('round-trips metric power through display conversion', () => {
      const display = displayMeasurementValue(100, 'power', 'metric');
      const back = canonicalMeasurementValue(display, 'power', 'metric');
      expect(back).toBeCloseTo(100, 0);
    });

    it('round-trips imperial weight through display conversion', () => {
      const display = displayMeasurementValue(1000, 'weight', 'imperial');
      const back = canonicalMeasurementValue(display, 'weight', 'imperial');
      expect(back).toBeCloseTo(1000, 0);
    });
  });

  describe('canonicalMeasurementValue', () => {
    it('returns metric power unchanged', () => {
      expect(canonicalMeasurementValue(100, 'power', 'metric')).toBe(100);
    });

    it('converts imperial weight display value to canonical', () => {
      const result = canonicalMeasurementValue(2205, 'weight', 'imperial');
      expect(result).toBeCloseTo(1000, 0);
    });
  });

  describe('formatMeasurement', () => {
    it('includes PS unit for metric power', () => {
      expect(formatMeasurement(100, 'power', 'metric')).toContain('PS');
    });

    it('includes lb unit for imperial weight', () => {
      expect(formatMeasurement(1000, 'weight', 'imperial')).toContain('lb');
    });
  });

  describe('powerToWeightLabel', () => {
    it('returns PS/t for metric', () => {
      expect(powerToWeightLabel('metric')).toBe('PS/t');
    });

    it('returns hp/ton for imperial', () => {
      expect(powerToWeightLabel('imperial')).toBe('hp/ton');
    });
  });
});
