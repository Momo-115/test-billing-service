/**
 * InvoiceAdapter - Contract Type Mapping
 * 
 * Maps between internal BillingRecord/BillingLineItem models and
 * the canonical @acme/contracts Invoice types for API responses.
 * 
 * This is a key integration point - ensures API responses conform
 * to the published contract schema.
 */

import {
  Invoice,
  InvoiceStatus,
  CustomerTier,
  LineItem,
  CreateInvoiceRequest,
} from '@acme/contracts';
import {
  BillingRecord,
  BillingLineItem,
  BillingStatus,
  AccountTier,
  CreateBillingRecordRequest,
} from '../models/BillingModels';

/**
 * Status mapping: Internal -> Contract
 */
const STATUS_TO_CONTRACT: Record<BillingStatus, InvoiceStatus> = {
  [BillingStatus.DRAFT]: InvoiceStatus.DRAFT,
  [BillingStatus.AWAITING_PAYMENT]: InvoiceStatus.PENDING,
  [BillingStatus.SETTLED]: InvoiceStatus.PAID,
  [BillingStatus.PARTIAL_REFUND]: InvoiceStatus.PARTIALLY_REFUNDED,
  [BillingStatus.FULL_REFUND]: InvoiceStatus.REFUNDED,
  [BillingStatus.VOIDED]: InvoiceStatus.VOID,
  [BillingStatus.PAST_DUE]: InvoiceStatus.OVERDUE,
};

/**
 * Status mapping: Contract -> Internal
 */
const STATUS_FROM_CONTRACT: Record<InvoiceStatus, BillingStatus> = {
  [InvoiceStatus.DRAFT]: BillingStatus.DRAFT,
  [InvoiceStatus.PENDING]: BillingStatus.AWAITING_PAYMENT,
  [InvoiceStatus.PAID]: BillingStatus.SETTLED,
  [InvoiceStatus.PARTIALLY_REFUNDED]: BillingStatus.PARTIAL_REFUND,
  [InvoiceStatus.REFUNDED]: BillingStatus.FULL_REFUND,
  [InvoiceStatus.VOID]: BillingStatus.VOIDED,
  [InvoiceStatus.OVERDUE]: BillingStatus.PAST_DUE,
};

/**
 * Tier mapping: Internal -> Contract
 */
const TIER_TO_CONTRACT: Record<AccountTier, CustomerTier> = {
  [AccountTier.BASIC]: CustomerTier.STARTER,
  [AccountTier.PRO]: CustomerTier.PROFESSIONAL,
  [AccountTier.CORPORATE]: CustomerTier.ENTERPRISE,
  [AccountTier.RESELLER]: CustomerTier.PARTNER,
};

/**
 * Tier mapping: Contract -> Internal
 */
const TIER_FROM_CONTRACT: Record<CustomerTier, AccountTier> = {
  [CustomerTier.STARTER]: AccountTier.BASIC,
  [CustomerTier.PROFESSIONAL]: AccountTier.PRO,
  [CustomerTier.ENTERPRISE]: AccountTier.CORPORATE,
  [CustomerTier.PARTNER]: AccountTier.RESELLER,
};

/**
 * InvoiceAdapter handles bidirectional mapping between internal
 * BillingRecord models and contract Invoice types.
 */
export class InvoiceAdapter {
  /**
   * Convert internal BillingRecord to contract Invoice
   */
  toContract(record: BillingRecord): Invoice {
    return {
      id: record.id,
      customerId: record.customerId,
      customerTier: TIER_TO_CONTRACT[record.customerAccountTier],
      lineItems: record.lineItems.map((item) => this.lineItemToContract(item)),
      subtotalCents: record.subtotal.cents,
      taxCents: record.taxAmount.cents,
      totalCents: record.total.cents,
      currency: record.subtotal.currency,
      status: STATUS_TO_CONTRACT[record.status],
      partialRefundAmount: record.refundedAmount?.cents,
      billingPeriodStart: record.periodStart.toISOString().split('T')[0],
      billingPeriodEnd: record.periodEnd.toISOString().split('T')[0],
      createdAt: record.createdAt.toISOString(),
      paidAt: record.paidAt?.toISOString(),
    };
  }

  /**
   * Convert internal line item to contract format
   */
  lineItemToContract(item: BillingLineItem): LineItem {
    return {
      id: item.id,
      description: item.description,
      quantity: item.quantity,
      unitPriceCents: item.unitPrice.cents,
      totalCents: item.lineTotal.cents,
      productId: item.productCode,
      isProrated: item.isProrated,
      proratedDays: item.prorationDetails?.billedDays,
    };
  }

  /**
   * Convert contract CreateInvoiceRequest to internal format
   */
  fromCreateRequest(request: CreateInvoiceRequest): CreateBillingRecordRequest {
    return {
      customerId: request.customerId,
      lineItems: request.lineItems.map((item) => ({
        productCode: item.productId || 'CUSTOM',
        description: item.description,
        quantity: item.quantity,
        unitPriceCents: item.unitPriceCents,
      })),
      periodStart: request.billingPeriodStart
        ? new Date(request.billingPeriodStart)
        : new Date(),
      periodEnd: request.billingPeriodEnd
        ? new Date(request.billingPeriodEnd)
        : this.getDefaultPeriodEnd(),
      currency: request.currency,
    };
  }

  /**
   * Convert contract status to internal status
   */
  statusFromContract(status: InvoiceStatus): BillingStatus {
    return STATUS_FROM_CONTRACT[status];
  }

  /**
   * Convert contract tier to internal tier
   */
  tierFromContract(tier: CustomerTier): AccountTier {
    return TIER_FROM_CONTRACT[tier];
  }

  /**
   * Convert internal status to contract status
   */
  statusToContract(status: BillingStatus): InvoiceStatus {
    return STATUS_TO_CONTRACT[status];
  }

  /**
   * Get default period end (end of current month)
   */
  private getDefaultPeriodEnd(): Date {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth() + 1, 0);
  }
}

/**
 * Default adapter instance
 */
export const invoiceAdapter = new InvoiceAdapter();
