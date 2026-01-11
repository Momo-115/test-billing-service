/**
 * ProrationCalculator - Canonical Proration Logic
 * 
 * This is the AUTHORITATIVE implementation of proration calculations for the
 * ACME platform. All services should use this implementation or defer to
 * billing-service for proration calculations.
 * 
 * Algorithm: (monthly_price × remaining_days) / total_days_in_period
 * Rounding: Applied only at the final result (not per-day)
 * 
 * @canonical This is the source of truth for proration
 */

import { Money, CurrencyCode } from '@acme/shared-domain';
import { ProrationDetails } from '../models/BillingModels';

/**
 * Input for proration calculation
 */
export interface ProrationInput {
  /** Monthly subscription price in cents */
  monthlyPriceCents: number;
  /** Currency code */
  currency: CurrencyCode;
  /** Start of the billing period */
  periodStart: Date;
  /** End of the billing period */
  periodEnd: Date;
  /** Date the subscription started (for mid-cycle starts) */
  subscriptionStartDate?: Date;
  /** Date the subscription ended (for mid-cycle cancellations) */
  subscriptionEndDate?: Date;
}

/**
 * Result of proration calculation
 */
export interface ProrationResult {
  /** Prorated amount */
  proratedAmount: Money;
  /** Details of the calculation */
  details: ProrationDetails;
  /** Human-readable explanation */
  explanation: string;
}

/**
 * ProrationCalculator implements the canonical proration algorithm.
 * 
 * Key characteristics:
 * - Uses actual calendar days (not 30-day approximation)
 * - Rounds only at the final result
 * - Handles mid-cycle starts, cancellations, and plan changes
 * 
 * @example
 * ```typescript
 * const calculator = new ProrationCalculator();
 * 
 * const result = calculator.calculateMidCycleStart({
 *   monthlyPriceCents: 2999,
 *   currency: 'USD',
 *   periodStart: new Date('2024-01-01'),
 *   periodEnd: new Date('2024-01-31'),
 *   subscriptionStartDate: new Date('2024-01-15')
 * });
 * 
 * // User started mid-month, pays for 17 days of 31
 * console.log(result.proratedAmount.format()); // $16.45
 * ```
 */
export class ProrationCalculator {
  /**
   * Calculate prorated amount for mid-cycle subscription start
   */
  calculateMidCycleStart(input: ProrationInput): ProrationResult {
    if (!input.subscriptionStartDate) {
      throw new Error('subscriptionStartDate required for mid-cycle start');
    }

    const totalDays = this.daysBetween(input.periodStart, input.periodEnd);
    const billedDays = this.daysBetween(input.subscriptionStartDate, input.periodEnd);

    return this.calculate(
      input.monthlyPriceCents,
      input.currency,
      totalDays,
      billedDays,
      'mid_cycle_start'
    );
  }

  /**
   * Calculate prorated refund for mid-cycle cancellation
   */
  calculateMidCycleCancel(input: ProrationInput): ProrationResult {
    if (!input.subscriptionEndDate) {
      throw new Error('subscriptionEndDate required for mid-cycle cancel');
    }

    const totalDays = this.daysBetween(input.periodStart, input.periodEnd);
    const unusedDays = this.daysBetween(input.subscriptionEndDate, input.periodEnd);

    return this.calculate(
      input.monthlyPriceCents,
      input.currency,
      totalDays,
      unusedDays,
      'mid_cycle_cancel'
    );
  }

  /**
   * Calculate prorated amount for plan change
   * Returns the difference to charge (or refund if negative)
   */
  calculatePlanChange(
    oldPriceCents: number,
    newPriceCents: number,
    currency: CurrencyCode,
    periodStart: Date,
    periodEnd: Date,
    changeDate: Date
  ): ProrationResult {
    const totalDays = this.daysBetween(periodStart, periodEnd);
    const remainingDays = this.daysBetween(changeDate, periodEnd);

    // Credit for unused time on old plan
    const oldPlanCredit = this.calculateRaw(oldPriceCents, totalDays, remainingDays);
    
    // Charge for remaining time on new plan
    const newPlanCharge = this.calculateRaw(newPriceCents, totalDays, remainingDays);

    // Net difference (positive = charge, negative = refund)
    const netCents = newPlanCharge - oldPlanCredit;
    const roundedCents = Math.round(netCents);

    const dailyDiff = (newPriceCents - oldPriceCents) / totalDays;

    return {
      proratedAmount: Money.fromCents(roundedCents, currency),
      details: {
        originalPeriodDays: totalDays,
        billedDays: remainingDays,
        dailyRate: Money.fromCents(Math.round(dailyDiff), currency),
        prorationReason: 'plan_change',
      },
      explanation: this.formatPlanChangeExplanation(
        oldPriceCents,
        newPriceCents,
        remainingDays,
        totalDays,
        roundedCents
      ),
    };
  }

  /**
   * Calculate prorated amount for a custom day range
   */
  calculateCustomRange(
    monthlyPriceCents: number,
    currency: CurrencyCode,
    totalDaysInPeriod: number,
    daysToBill: number,
    reason: 'mid_cycle_start' | 'mid_cycle_cancel' | 'plan_change' = 'mid_cycle_start'
  ): ProrationResult {
    return this.calculate(
      monthlyPriceCents,
      currency,
      totalDaysInPeriod,
      daysToBill,
      reason
    );
  }

  /**
   * Core proration calculation
   * 
   * Formula: (monthly_price × days_to_bill) / total_days
   * Rounding: Math.round() applied only to final result
   */
  private calculate(
    monthlyPriceCents: number,
    currency: CurrencyCode,
    totalDays: number,
    billedDays: number,
    reason: 'mid_cycle_start' | 'mid_cycle_cancel' | 'plan_change'
  ): ProrationResult {
    // Calculate exact prorated amount (no intermediate rounding)
    const exactAmount = this.calculateRaw(monthlyPriceCents, totalDays, billedDays);
    
    // Round only at the final result
    const roundedCents = Math.round(exactAmount);

    const dailyRate = monthlyPriceCents / totalDays;

    return {
      proratedAmount: Money.fromCents(roundedCents, currency),
      details: {
        originalPeriodDays: totalDays,
        billedDays,
        dailyRate: Money.fromCents(Math.round(dailyRate), currency),
        prorationReason: reason,
      },
      explanation: this.formatExplanation(
        monthlyPriceCents,
        billedDays,
        totalDays,
        roundedCents,
        reason
      ),
    };
  }

  /**
   * Raw calculation without rounding (for intermediate values)
   */
  private calculateRaw(
    monthlyPriceCents: number,
    totalDays: number,
    billedDays: number
  ): number {
    return (monthlyPriceCents * billedDays) / totalDays;
  }

  /**
   * Calculate days between two dates (inclusive of end date)
   */
  private daysBetween(start: Date, end: Date): number {
    const msPerDay = 24 * 60 * 60 * 1000;
    const startMs = start.getTime();
    const endMs = end.getTime();
    
    // Add 1 to include the end date
    return Math.ceil((endMs - startMs) / msPerDay) + 1;
  }

  /**
   * Format human-readable explanation
   */
  private formatExplanation(
    monthlyPriceCents: number,
    billedDays: number,
    totalDays: number,
    resultCents: number,
    reason: string
  ): string {
    const monthlyDollars = (monthlyPriceCents / 100).toFixed(2);
    const resultDollars = (resultCents / 100).toFixed(2);

    if (reason === 'mid_cycle_start') {
      return `Prorated charge: $${monthlyDollars} × (${billedDays}/${totalDays} days) = $${resultDollars}`;
    } else if (reason === 'mid_cycle_cancel') {
      return `Prorated refund: $${monthlyDollars} × (${billedDays}/${totalDays} unused days) = $${resultDollars}`;
    }
    return `Prorated amount: $${resultDollars} for ${billedDays} of ${totalDays} days`;
  }

  /**
   * Format plan change explanation
   */
  private formatPlanChangeExplanation(
    oldPriceCents: number,
    newPriceCents: number,
    remainingDays: number,
    totalDays: number,
    netCents: number
  ): string {
    const oldDollars = (oldPriceCents / 100).toFixed(2);
    const newDollars = (newPriceCents / 100).toFixed(2);
    const netDollars = (Math.abs(netCents) / 100).toFixed(2);
    const direction = netCents >= 0 ? 'charge' : 'credit';

    return `Plan change from $${oldDollars} to $${newDollars} with ${remainingDays}/${totalDays} days remaining: $${netDollars} ${direction}`;
  }
}

/**
 * Default calculator instance
 */
export const prorationCalculator = new ProrationCalculator();

/**
 * Convenience function for common proration calculation
 */
export function calculateProration(
  monthlyPriceCents: number,
  currency: CurrencyCode,
  periodStart: Date,
  periodEnd: Date,
  startDate: Date
): ProrationResult {
  return prorationCalculator.calculateMidCycleStart({
    monthlyPriceCents,
    currency,
    periodStart,
    periodEnd,
    subscriptionStartDate: startDate,
  });
}
