/**
 * Invoice Routes - REST API endpoints for invoice management
 */

import { Router, Request, Response } from 'express';
import { CreateInvoiceRequest } from '@acme/contracts';
import { invoiceService } from '../services/InvoiceService';
import { invoiceAdapter } from '../adapters/InvoiceAdapter';
import {
  authMiddleware,
  requirePermission,
  AuthenticatedRequest,
} from '../middleware/AuthMiddleware';

const router = Router();

// Apply auth to all routes
router.use(authMiddleware);

/**
 * POST /invoices - Create new invoice
 */
router.post(
  '/',
  requirePermission('invoice', 'create'),
  async (req: Request, res: Response) => {
    try {
      const authReq = req as AuthenticatedRequest;
      const createRequest: CreateInvoiceRequest = req.body;

      // Convert to internal format
      const internalRequest = invoiceAdapter.fromCreateRequest(createRequest);

      // Create billing record
      const record = await invoiceService.createBillingRecord(
        internalRequest,
        authReq.user.userId
      );

      // Convert to contract format for response
      const invoice = invoiceAdapter.toContract(record);

      res.status(201).json(invoice);
    } catch (error) {
      console.error('Error creating invoice:', error);
      res.status(500).json({ error: 'Failed to create invoice' });
    }
  }
);

/**
 * GET /invoices/:id - Get invoice by ID
 */
router.get(
  '/:id',
  requirePermission('invoice', 'read'),
  async (req: Request, res: Response) => {
    try {
      const record = await invoiceService.getBillingRecord(req.params.id);

      if (!record) {
        res.status(404).json({ error: 'Invoice not found' });
        return;
      }

      const invoice = invoiceAdapter.toContract(record);
      res.json(invoice);
    } catch (error) {
      console.error('Error fetching invoice:', error);
      res.status(500).json({ error: 'Failed to fetch invoice' });
    }
  }
);

/**
 * GET /invoices - List invoices
 */
router.get(
  '/',
  requirePermission('invoice', 'list'),
  async (req: Request, res: Response) => {
    try {
      const authReq = req as AuthenticatedRequest;
      const customerId = req.query.customerId as string;

      // If not admin, can only list own invoices
      const targetCustomerId =
        authReq.user.roles.includes('admin') && customerId
          ? customerId
          : authReq.user.userId;

      const records = await invoiceService.listByCustomer(targetCustomerId);
      const invoices = records.map((r) => invoiceAdapter.toContract(r));

      res.json(invoices);
    } catch (error) {
      console.error('Error listing invoices:', error);
      res.status(500).json({ error: 'Failed to list invoices' });
    }
  }
);

/**
 * POST /invoices/:id/refund - Process refund
 */
router.post(
  '/:id/refund',
  requirePermission('refund', 'create'),
  async (req: Request, res: Response) => {
    try {
      const authReq = req as AuthenticatedRequest;
      const { amountCents } = req.body;

      const record = await invoiceService.processRefund(
        req.params.id,
        amountCents,
        authReq.user.userId
      );

      if (!record) {
        res.status(404).json({ error: 'Invoice not found' });
        return;
      }

      const invoice = invoiceAdapter.toContract(record);
      res.json(invoice);
    } catch (error) {
      console.error('Error processing refund:', error);
      res.status(500).json({ error: 'Failed to process refund' });
    }
  }
);

export default router;
