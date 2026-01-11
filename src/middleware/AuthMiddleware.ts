/**
 * AuthMiddleware - Authentication middleware for billing service
 * 
 * Wraps @acme/auth-lib for Express middleware usage.
 * Note: This service calls it "AuthService" internally, but the underlying
 * implementation is the TokenVerifier from @acme/auth-lib.
 */

import { Request, Response, NextFunction } from 'express';
import {
  TokenVerifier,
  createTokenVerifier,
  ClaimsMapper,
  UserContext,
  PolicyEngine,
  ResourceType,
  Action,
} from '@acme/auth-lib';

/**
 * Extended Express Request with user context
 */
export interface AuthenticatedRequest extends Request {
  user: UserContext;
  authService: AuthService;
}

/**
 * AuthService wraps the auth library for billing-specific usage.
 * 
 * This is the main auth entry point for billing-service.
 * Internally uses TokenVerifier and ClaimsMapper from @acme/auth-lib.
 */
export class AuthService {
  private tokenVerifier: TokenVerifier;
  private claimsMapper: ClaimsMapper;
  private policyEngine: PolicyEngine;

  constructor() {
    this.tokenVerifier = createTokenVerifier();
    this.claimsMapper = new ClaimsMapper();
    this.policyEngine = new PolicyEngine();
  }

  /**
   * Authenticate a request by validating the bearer token
   */
  authenticate(authHeader: string | undefined): UserContext | null {
    if (!authHeader) {
      return null;
    }

    const result = this.tokenVerifier.verify(authHeader);
    if (!result.valid || !result.token) {
      return null;
    }

    return this.claimsMapper.mapToUserContext(result.token, authHeader);
  }

  /**
   * Check if user can perform action on resource
   */
  authorize(
    user: UserContext,
    resource: ResourceType,
    action: Action
  ): boolean {
    const result = this.policyEngine.checkPermission({
      user,
      resource,
      action,
    });
    return result.allowed;
  }

  /**
   * Check if user can access a specific invoice
   */
  canAccessInvoice(user: UserContext, invoiceOwnerId: string): boolean {
    // Admins can access any invoice
    if (user.roles.includes('admin')) {
      return true;
    }

    // Users can access their own invoices
    if (user.userId === invoiceOwnerId) {
      return true;
    }

    // Org members can access org invoices
    if (user.organizationId) {
      return true; // Simplified - real impl would check org ownership
    }

    return false;
  }
}

// Singleton instance
const authService = new AuthService();

/**
 * Express middleware for authentication
 * 
 * Usage:
 * ```
 * app.use(authMiddleware);
 * ```
 */
export function authMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const authHeader = req.headers.authorization;
  const user = authService.authenticate(authHeader);

  if (!user) {
    res.status(401).json({
      error: 'Unauthorized',
      message: 'Valid authentication token required',
    });
    return;
  }

  (req as AuthenticatedRequest).user = user;
  (req as AuthenticatedRequest).authService = authService;
  next();
}

/**
 * Middleware factory for requiring specific permissions
 */
export function requirePermission(resource: ResourceType, action: Action) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const authReq = req as AuthenticatedRequest;
    
    if (!authReq.user) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    if (!authService.authorize(authReq.user, resource, action)) {
      res.status(403).json({
        error: 'Forbidden',
        message: `Permission denied: ${action} on ${resource}`,
      });
      return;
    }

    next();
  };
}

export { authService };
