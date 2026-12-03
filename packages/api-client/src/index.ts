/**
 * API Client - Generated TypeScript client for MiniBank API
 * 
 * Consumed by web, mobile, and partner integrations.
 * Generated from contracts package (TypeBox -> OpenAPI -> client).
 */

import type { GatewayConfig } from '@minibank/config';
import type {
  CustomerResponse,
  RegisterRequest,
  LoginRequest,
  TokenResponse,
  RefreshRequest,
  AccountResponse,
  TransactionRequest,
  TransactionResponse,
  TransactionPreviewRequest,
  TransactionPreviewResponse,
  LedgerPostingResponse,
  CertificationResponse,
  CertificationDecisionRequest,
  HealthResponse,
  ReadinessResponse,
  ProblemDetails,
  CursorPagination,
} from '@minibank/contracts';

// ============================================================================
// HTTP Client
// ============================================================================

export interface ApiClientOptions {
  baseUrl: string;
  accessToken: string | undefined;
  timeout?: number;
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly problem: ProblemDetails,
    public readonly response: Response
  ) {
    super(problem.detail);
    this.name = 'ApiError';
  }
}

export class MiniBankApiClient {
  private baseUrl: string;
  private defaultHeaders: Record<string, string>;
  private timeout: number;
  
  constructor(options: ApiClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/$/, '');
    this.timeout = options.timeout ?? 30000;
    this.defaultHeaders = {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    };
    if (options.accessToken) {
      this.defaultHeaders['Authorization'] = `Bearer ${options.accessToken}`;
    }
  }
  
  setAccessToken(token: string): void {
    this.defaultHeaders['Authorization'] = `Bearer ${token}`;
  }
  
  clearAccessToken(): void {
    delete this.defaultHeaders['Authorization'];
  }
  
  private async request<T>(
    method: string,
    path: string,
    body?: unknown,
    idempotencyKey?: string
  ): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    const headers = { ...this.defaultHeaders };
    
    if (idempotencyKey) {
      headers['Idempotency-Key'] = idempotencyKey;
    }
    
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeout);
    
    try {
      const requestBody = body ? JSON.stringify(body) : null;
      const response = await fetch(url, {
        method,
        headers,
        body: requestBody,
        signal: controller.signal,
      });
      
      clearTimeout(timeoutId);
      
      // Handle 204 No Content
      if (response.status === 204) {
        return undefined as T;
      }
      
      const data = await response.json().catch(() => ({}));
      
      if (!response.ok) {
        const problem = data as ProblemDetails;
        throw new ApiError(response.status, problem, response);
      }
      
      return data as T;
    } catch (error) {
      clearTimeout(timeoutId);
      if (error instanceof ApiError) throw error;
      if (error instanceof DOMException && error.name === 'AbortError') {
        throw new Error('Request timeout');
      }
      throw error;
    }
  }
  
  // ---------------------------------------------------------------------------
  // Authentication
  // ---------------------------------------------------------------------------
  
  async register(data: RegisterRequest): Promise<CustomerResponse> {
    return this.request<CustomerResponse>('POST', '/v1/users', data);
  }
  
  async login(data: LoginRequest): Promise<TokenResponse> {
    return this.request<TokenResponse>('POST', '/v1/auth/token', data);
  }
  
  async refreshToken(data: RefreshRequest): Promise<TokenResponse> {
    return this.request<TokenResponse>('POST', '/v1/auth/token/refresh', data);
  }
  
  // ---------------------------------------------------------------------------
  // Customer
  // ---------------------------------------------------------------------------
  
  async getCustomer(userId: string): Promise<CustomerResponse> {
    return this.request<CustomerResponse>('GET', `/v1/users/${userId}`);
  }
  
  async getCertificationStatus(userId: string): Promise<CertificationResponse> {
    return this.request<CertificationResponse>('GET', `/v1/users/${userId}/certification`);
  }
  
  // ---------------------------------------------------------------------------
  // Accounts
  // ---------------------------------------------------------------------------
  
  async listAccounts(pagination?: CursorPagination): Promise<{ items: AccountResponse[]; next_cursor?: string; has_more: boolean }> {
    const params = new URLSearchParams();
    if (pagination?.limit) params.set('limit', String(pagination.limit));
    if (pagination?.cursor) params.set('cursor', pagination.cursor);
    const query = params.toString() ? `?${params}` : '';
    return this.request('GET', `/v1/accounts${query}`);
  }
  
  async getAccount(accountId: string): Promise<AccountResponse> {
    return this.request<AccountResponse>('GET', `/v1/accounts/${accountId}`);
  }
  
  // ---------------------------------------------------------------------------
  // Transactions
  // ---------------------------------------------------------------------------
  
  async createTransaction(
    data: TransactionRequest,
    idempotencyKey: string
  ): Promise<TransactionResponse> {
    return this.request<TransactionResponse>('POST', '/v1/transactions', data, idempotencyKey);
  }
  
  async previewTransaction(data: TransactionPreviewRequest): Promise<TransactionPreviewResponse> {
    return this.request<TransactionPreviewResponse>('POST', '/v1/transactions/preview', data);
  }
  
  async getTransaction(transactionId: string): Promise<TransactionResponse> {
    return this.request<TransactionResponse>('GET', `/v1/transactions/${transactionId}`);
  }
  
  async listTransactions(
    accountId: string,
    filters?: {
      from?: string;
      to?: string;
      direction?: 'DEBIT' | 'CREDIT';
      min_amount?: number;
      max_amount?: number;
      pagination?: CursorPagination;
    }
  ): Promise<{ items: TransactionResponse[]; next_cursor?: string; has_more: boolean }> {
    const params = new URLSearchParams();
    if (filters?.from) params.set('from', filters.from);
    if (filters?.to) params.set('to', filters.to);
    if (filters?.direction) params.set('direction', filters.direction);
    if (filters?.min_amount) params.set('min_amount', String(filters.min_amount));
    if (filters?.max_amount) params.set('max_amount', String(filters.max_amount));
    if (filters?.pagination?.limit) params.set('limit', String(filters.pagination.limit));
    if (filters?.pagination?.cursor) params.set('cursor', filters.pagination.cursor);
    const query = params.toString() ? `?${params}` : '';
    return this.request('GET', `/v1/accounts/${accountId}/transactions${query}`);
  }
  
  async getTransactionPostings(transactionId: string): Promise<LedgerPostingResponse[]> {
    return this.request<LedgerPostingResponse[]>('GET', `/v1/transactions/${transactionId}/postings`);
  }
  
  // ---------------------------------------------------------------------------
  // Bank Officer (Certification)
  // ---------------------------------------------------------------------------
  
  async decideCertification(
    certificationId: string,
    data: CertificationDecisionRequest
  ): Promise<CertificationResponse> {
    return this.request<CertificationResponse>('POST', `/v1/certifications/${certificationId}/decision`, data);
  }
  
  // ---------------------------------------------------------------------------
  // Health
  // ---------------------------------------------------------------------------
  
  async health(): Promise<HealthResponse> {
    return this.request<HealthResponse>('GET', '/healthz');
  }
  
  async readiness(): Promise<ReadinessResponse> {
    return this.request<ReadinessResponse>('GET', '/readyz');
  }
}

// ============================================================================
// Factory
// ============================================================================

export function createApiClient(config: GatewayConfig, accessToken?: string): MiniBankApiClient {
  return new MiniBankApiClient({
    baseUrl: `http://${config.GATEWAY_HOST}:${config.GATEWAY_PORT}`,
    accessToken,
  });
}

// ============================================================================
// Partner Client (OAuth2)
// ============================================================================

export interface PartnerClientOptions {
  baseUrl: string;
  clientId: string;
  clientSecret: string;
  scopes: string[];
}

export class PartnerApiClient {
  private client: MiniBankApiClient;
  private token?: string;
  private tokenExpiry = 0;
  
  constructor(private options: PartnerClientOptions) {
    this.client = new MiniBankApiClient({ baseUrl: options.baseUrl, accessToken: undefined });
  }
  
  private async ensureToken(): Promise<void> {
    if (this.token && Date.now() < this.tokenExpiry - 60000) return; // Refresh 1 min early
    
    const response = await fetch(`${this.options.baseUrl}/v1/auth/token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Basic ${btoa(`${this.options.clientId}:${this.options.clientSecret}`)}`,
      },
      body: JSON.stringify({
        grant_type: 'client_credentials',
        scope: this.options.scopes.join(' '),
      }),
    });
    
    if (!response.ok) {
      throw new Error('Failed to obtain partner token');
    }
    
    const data = await response.json() as { access_token: string; expires_in: number };
    this.token = data.access_token;
    this.tokenExpiry = Date.now() + data.expires_in * 1000;
    this.client.setAccessToken(this.token);
  }
  
  async getAccount(accountId: string): Promise<AccountResponse> {
    await this.ensureToken();
    return this.client.getAccount(accountId);
  }
  
  async listTransactions(accountId: string, filters?: Parameters<MiniBankApiClient['listTransactions']>[1]) {
    await this.ensureToken();
    return this.client.listTransactions(accountId, filters);
  }
  
  async createTransaction(data: TransactionRequest, idempotencyKey: string): Promise<TransactionResponse> {
    await this.ensureToken();
    return this.client.createTransaction(data, idempotencyKey);
  }
}