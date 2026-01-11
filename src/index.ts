/**
 * ACME Billing Service
 * 
 * Handles invoice generation, billing records, and proration calculations.
 * 
 * Architecture:
 * - Uses @acme/contracts for API types
 * - Uses @acme/auth-lib for authentication (via AuthMiddleware)
 * - Uses @acme/shared-domain for domain types (Money, OrderStatus)
 * - Internal models in /models differ from contract types
 * - Adapters in /adapters handle mapping
 */

import express from 'express';
import invoiceRoutes from './routes/invoices';

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(express.json());

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'healthy', service: 'billing-service' });
});

// Routes
app.use('/api/v1/invoices', invoiceRoutes);

// Error handler
app.use((err: Error, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

// Start server
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Billing service running on port ${PORT}`);
  });
}

export default app;
