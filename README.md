# ACME Billing Service

Invoice generation and billing management service for the ACME platform.

## Overview
This service is responsible for creating and managing invoices, handling refunds, and supporting billing-period operations (including mid-cycle changes).

## What it contains (high level)
- HTTP API for invoice operations
- Internal billing domain models
- Adapters that translate between internal models and shared contract types
- Billing calculations (including proration)
- Authentication and authorization enforcement at the API boundary

## Dependencies (high level)
- Shared contract definitions package (API schemas / shared request & response types)
- Shared authentication/authorization library
- Shared domain types (money, status/state types)

## Notes for contributors
- Keep contract-mapping logic centralized (avoid spreading mapping across route handlers).
- Treat billing calculations as pure functions where possible.
- Authorization should be enforced consistently for mutating endpoints.
