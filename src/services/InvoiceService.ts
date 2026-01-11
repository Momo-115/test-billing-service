/**
 * InvoiceService - Core billing operations
 * 
 * Handles creation, retrieval, and management of billing records.
 * Uses internal BillingRecord models, adapters convert to/from contract types.
 */

import { v4 as uuidv4 } from 'uuid';
import { Money, OrderStatus } from '@acme/shared-domain';
import {
  BillingRecord,
  BillingLineItem,
  BillingStatus,
  AccountTier,
  CreateBillingRecordRequest,
} from '../models/BillingModels';
import { ProrationCalculator, ProrationInput } from './ProrationCalculator';

/**
 * In-memory storage (would be database in production)
 */
const billingRecords: Map<string, BillingRecord> = new Map();

/**
 * InvoiceService manages billing record lifecycle
 */
export class InvoiceService {
  private prorationCalculator: ProrationCalculator;

  constructor() {
    this.prorationCalculator = new ProrationCalculator();
  }

  /**
   * Create a new billing record
   */
  async createBillingRecord(
    request: CreateBillingRecordRequest,
    userId: string
  ): Promise<BillingRecord> {
    const id = uuidv4();
    const now = new Date();
    const currency = request.currency as 'USD' | 'EUR' | 'GBP' | 'CAD' | 'AUD';

    // Convert line items
    const lineItems: BillingLineItem[] = request.lineItems.map((item) => {
      const unitPrice = Money.fromCents(item.unitPriceCents, currency);
      const lineTotal = unitPrice.multiply(item.quantity);

      return {
        id: uuidv4(),
        productCode: item.productCode,
        description: item.description,
        quantity: item.quantity,
        unitPrice,
        lineTotal,
        isProrated: false,
      };
    });

    // Calculate totals
    const subtotal = lineItems.reduce(
      (sum, item) => sum.add(item.lineTotal),
      Money.zero(currency)
    );
    const taxAmount = subtotal.multiply(0.0); // Simplified - no tax calc
    const total = subtotal.add(taxAmount);

    const record: BillingRecord = {
      id,
      customerId: request.customerId,
      customerAccountTier: AccountTier.BASIC, // Would be fetched from customer
      lineItems,
      subtotal,
      taxAmount,
      total,
      status: BillingStatus.DRAFT,
      periodStart: request.periodStart,
      periodEnd: request.periodEnd,
      createdAt: now,
      updatedAt: now,
      auditTrail: [
        {
          timestamp: now,
          action: 'created',
          userId,
          details: { source: 'api' },
        },
      ],
    };

    billingRecords.set(id, record);
    return record;
  }

  /**
   * Create a prorated billing record for mid-cycle start
   */
  async createProratedBillingRecord(
    request: CreateBillingRecordRequest,
    subscriptionStartDate: Date,
    userId: string
  ): Promise<BillingRecord> {
    const currency = request.currency as 'USD' | 'EUR' | 'GBP' | 'CAD' | 'AUD';
    
    // Calculate proration for each line item
    const lineItems: BillingLineItem[] = request.lineItems.map((item) => {
      const prorationInput: ProrationInput = {
        monthlyPriceCents: item.unitPriceCents * item.quantity,
        currency,
        periodStart: request.periodStart,
        periodEnd: request.periodEnd,
        subscriptionStartDate,
      };

      const prorationResult = this.prorationCalculator.calculateMidCycleStart(
        prorationInput
      );

      return {
        id: uuidv4(),
        productCode: item.productCode,
        description: `${item.description} (prorated)`,
        quantity: item.quantity,
        unitPrice: Money.fromCents(item.unitPriceCents, currency),
        lineTotal: prorationResult.proratedAmount,
        isProrated: true,
        prorationDetails: prorationResult.details,
      };
    });

    const subtotal = lineItems.reduce(
      (sum, item) => sum.add(item.lineTotal),
      Money.zero(currency)
    );

    const record: BillingRecord = {
      id: uuidv4(),
      customerId: request.customerId,
      customerAccountTier: AccountTier.BASIC,
      lineItems,
      subtotal,
      taxAmount: Money.zero(currency),
      total: subtotal,
      status: BillingStatus.DRAFT,
      periodStart: request.periodStart,
      periodEnd: request.periodEnd,
      createdAt: new Date(),
      updatedAt: new Date(),
      auditTrail: [
        {
          timestamp: new Date(),
          action: 'created_prorated',
          userId,
          details: { subscriptionStartDate: subscriptionStartDate.toISOString() },
        },
      ],
    };

    billingRecords.set(record.id, record);
    return record;
  }

  /**
   * Get billing record by ID
   */
  async getBillingRecord(id: string): Promise<BillingRecord | null> {
    return billingRecords.get(id) || null;
  }

  /**
   * List billing records for a customer
   */
  async listByCustomer(customerId: string): Promise<BillingRecord[]> {
    return Array.from(billingRecords.values()).filter(
      (record) => record.customerId === customerId
    );
  }

  /**
   * Update billing record status
   */
  async updateStatus(
    id: string,
    status: BillingStatus,
    userId: string
  ): Promise<BillingRecord | null> {
    const record = billingRecords.get(id);
    if (!record) return null;

    const updated: BillingRecord = {
      ...record,
      status,
      updatedAt: new Date(),
      paidAt: status === BillingStatus.SETTLED ? new Date() : record.paidAt,
      auditTrail: [
        ...record.auditTrail,
        {
          timestamp: new Date(),
          action: `status_changed_to_${status}`,
          userId,
        },
      ],
    };

    billingRecords.set(id, updated);
    return updated;
  }

  /**
   * Process refund for a billing record
   */
  async processRefund(
    id: string,
    amountCents: number,
    userId: string
  ): Promise<BillingRecord | null> {
    const record = billingRecords.get(id);
    if (!record) return null;

    const currency = record.total.currency;
    const refundAmount = Money.fromCents(amountCents, currency);
    const isPartial = refundAmount.cents < record.total.cents;

    const updated: BillingRecord = {
      ...record,
      status: isPartial ? BillingStatus.PARTIAL_REFUND : BillingStatus.FULL_REFUND,
      refundedAmount: refundAmount,
      orderStatus: isPartial ? OrderStatus.REFUNDED_PARTIAL : OrderStatus.REFUNDED,
      updatedAt: new Date(),
      auditTrail: [
        ...record.auditTrail,
        {
          timestamp: new Date(),
          action: 'refund_processed',
          userId,
          details: { amountCents, isPartial },
        },
      ],
    };

    billingRecords.set(id, updated);
    return updated;
  }
}

/**
 * Default service instance
 */
export const invoiceService = new InvoiceService();
