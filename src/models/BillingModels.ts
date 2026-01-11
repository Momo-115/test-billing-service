/**
 * Internal Billing Domain Models
 * 
 * These are internal representations used within billing-service.
 * They differ from @acme/contracts types and require mapping via adapters.
 * 
 * Key differences from contract types:
 * - Uses Money value objects instead of raw cents
 * - Has additional internal fields (internalNotes, auditTrail)
 * - Uses "BillingRecord" instead of "Invoice"
 */

import { Money, OrderStatus } from '@acme/shared-domain';

/**
 * Internal billing status (maps to InvoiceStatus from contracts)
 */
export enum BillingStatus {
  DRAFT = 'DRAFT',
  AWAITING_PAYMENT = 'AWAITING_PAYMENT',  // Maps to PENDING
  SETTLED = 'SETTLED',                     // Maps to PAID
  PARTIAL_REFUND = 'PARTIAL_REFUND',
  FULL_REFUND = 'FULL_REFUND',
  VOIDED = 'VOIDED',
  PAST_DUE = 'PAST_DUE',
}

/**
 * Internal tier representation
 */
export enum AccountTier {
  BASIC = 'BASIC',           // Maps to STARTER
  PRO = 'PRO',               // Maps to PROFESSIONAL
  CORPORATE = 'CORPORATE',   // Maps to ENTERPRISE
  RESELLER = 'RESELLER',     // Maps to PARTNER
}

/**
 * Internal line item representation
 */
export interface BillingLineItem {
  id: string;
  productCode: string;
  description: string;
  quantity: number;
  unitPrice: Money;
  lineTotal: Money;
  isProrated: boolean;
  prorationDetails?: ProrationDetails;
}

/**
 * Proration calculation details
 */
export interface ProrationDetails {
  originalPeriodDays: number;
  billedDays: number;
  dailyRate: Money;
  prorationReason: 'mid_cycle_start' | 'mid_cycle_cancel' | 'plan_change';
}

/**
 * Internal billing record (equivalent to Invoice in contracts)
 */
export interface BillingRecord {
  id: string;
  customerId: string;
  customerAccountTier: AccountTier;
  
  // Financial
  lineItems: BillingLineItem[];
  subtotal: Money;
  taxAmount: Money;
  total: Money;
  refundedAmount?: Money;
  
  // Status
  status: BillingStatus;
  orderStatus?: OrderStatus;
  
  // Dates
  periodStart: Date;
  periodEnd: Date;
  createdAt: Date;
  updatedAt: Date;
  paidAt?: Date;
  
  // Internal fields (not exposed via API)
  internalNotes?: string;
  auditTrail: AuditEntry[];
}

/**
 * Audit trail entry
 */
export interface AuditEntry {
  timestamp: Date;
  action: string;
  userId: string;
  details?: Record<string, unknown>;
}

/**
 * Create billing record request (internal)
 */
export interface CreateBillingRecordRequest {
  customerId: string;
  lineItems: Array<{
    productCode: string;
    description: string;
    quantity: number;
    unitPriceCents: number;
  }>;
  periodStart: Date;
  periodEnd: Date;
  currency: string;
}
