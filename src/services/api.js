import { getAuthToken } from '../utils/authSession';

const API_BASE = import.meta.env.VITE_API_BASE ?? '/api';

export function buildApiUrl(path) {
  if (/^https?:\/\//i.test(API_BASE)) return `${API_BASE}${path}`;
  const base = `${API_BASE}${path}`;
  if (typeof window !== 'undefined') {
    const origin = window.location?.origin || 'http://localhost';
    return new URL(base, origin).toString();
  }
  return base;
}

function toQuery(params = {}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    query.set(key, String(value));
  }
  const str = query.toString();
  return str ? `?${str}` : '';
}

function getToken() {
  return getAuthToken();
}

async function request(path, options = {}) {
  const {
    method = 'GET',
    body,
    headers = {},
    auth = false,
    signal,
    timeoutMs,
  } = options;

  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;
  const finalHeaders = { ...headers };
  const requestTimeoutMs = timeoutMs ?? (isFormData ? 90_000 : 30_000);
  const timeoutController = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId = timeoutController
    ? setTimeout(() => timeoutController.abort(), requestTimeoutMs)
    : null;
  const requestSignal = timeoutController && signal
    ? (typeof AbortSignal !== 'undefined' && typeof AbortSignal.any === 'function'
      ? AbortSignal.any([signal, timeoutController.signal])
      : signal)
    : (signal ?? timeoutController?.signal);

  if (!isFormData && body !== undefined) {
    finalHeaders['Content-Type'] = finalHeaders['Content-Type'] ?? 'application/json';
  }

  if (auth) {
    const token = getToken();
    if (token) finalHeaders.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(buildApiUrl(path), {
    method,
    headers: finalHeaders,
    body: body === undefined ? undefined : (isFormData ? body : JSON.stringify(body)),
    signal: requestSignal,
  }).catch((error) => {
    if (error?.name === 'AbortError') {
      const timeoutError = new Error('The server took too long to respond. Please check your connection and try again.');
      timeoutError.code = 'REQUEST_TIMEOUT';
      timeoutError.retryable = true;
      throw timeoutError;
    }
    throw error;
  }).finally(() => {
    if (timeoutId) clearTimeout(timeoutId);
  });

  if (response.status === 204) return null;

  const contentType = response.headers.get('content-type') ?? '';
  let payload = null;

  if (contentType.includes('application/json')) {
    payload = await response.json().catch(() => ({}));
  } else {
    const text = await response.text().catch(() => '');
    if (text && /(?:<!doctype html>|<html[\s>]|504\s+Gateway\s+Time-out|openresty|APISIX)/i.test(text)) {
      const cannotMatch = text.match(/Cannot\s+\w+\s+([^\s<]+)/i);
      payload = {
        message: cannotMatch?.[1]
          ? `API route not found: ${cannotMatch[1]}. Restart the backend server and try again.`
          : response.status === 504
            ? 'The server took too long to complete this request. Please wait a moment and try again.'
            : 'The server returned an invalid error response. Please try again.',
        retryable: response.status === 502 || response.status === 503 || response.status === 504,
      };
    } else {
      payload = text ? { message: text } : {};
    }
  }

  if (typeof payload?.message === 'string'
      && /(?:<!doctype html>|<html[\s>]|504\s+Gateway\s+Time-out|openresty|APISIX)/i.test(payload.message)) {
    payload = {
      ...payload,
      message: response.status === 504
        ? 'The server took too long to complete this request. Please wait a moment and try again.'
        : 'The server returned an invalid error response. Please try again.',
      retryable: response.status === 502 || response.status === 503 || response.status === 504,
    };
  }

  if (!response.ok) {
    const error = new Error(
      payload?.message ?? payload?.error ?? `Request failed with status ${response.status}`
    );
    error.status = response.status;
    error.payload = payload;
    throw error;
  }

  return payload;
}

export const authAPI = {
  register: (data) => request('/auth/register', { method: 'POST', body: data }),
  login: (data) => request('/auth/login', { method: 'POST', body: data }),
  verifyOtp: (data) => request('/auth/verify-otp', { method: 'POST', body: data }),
  resendOtp: (data) => request('/auth/resend-otp', { method: 'POST', body: data }),
  saveDevice: (data) =>
    request('/auth/save-device', { method: 'POST', body: data, auth: true }),
  getGoogleRegistrationContext: (ticket) => request(`/auth/google-registration-context?ticket=${encodeURIComponent(ticket)}`),
  storeHubContext: () => request('/auth/store-hub/context', { auth: true }),
  registerBusiness: (data, files, idempotencyKey) => {
    const body=new FormData();
    body.append('application',JSON.stringify(data));
    for(const [type,file] of Object.entries(files??{})) if(file) body.append(`document_${type}`,file);
    return request('/store-hub/business-registration', {
    method: 'POST', body, auth: false,
    headers: { 'Idempotency-Key': idempotencyKey },
  });
  },
  resendStoreHubPublicOwnerVerification: (businessId,email) => request(`/store-hub/business-registration/${encodeURIComponent(businessId)}/owner-verification`, { method:'POST', body:{email} }),
  storeHubManagerRegistration: (businessId) => request(`/store-hub/businesses/${encodeURIComponent(businessId)}/registration`, { auth: true, timeoutMs: 9_000 }),
  storeHubSettings: () => request('/store-hub/settings', { auth: true }),
  updateStoreHubSettings: (data) => request('/store-hub/settings', { method: 'PUT', body: data, auth: true }),
  uploadStoreHubBusinessProfileImage: (file) => {
    const body = new FormData();
    body.append('file', file);
    return request('/store-hub/settings/profile-image', { method: 'POST', body, auth: true });
  },
  removeStoreHubBusinessProfileImage: () => request('/store-hub/settings/profile-image', { method: 'DELETE', auth: true }),
  saveStoreHubLegalDetails: (businessId, data) => request(`/store-hub/businesses/${encodeURIComponent(businessId)}/registration/legal-details`, { method: 'PUT', body: data, auth: true }),
  sendStoreHubOwnerVerification: (businessId) => request(`/store-hub/businesses/${encodeURIComponent(businessId)}/registration/owner-verification`, { method: 'POST', auth: true }),
  confirmStoreHubOwnerEmail: (token) => request('/store-hub/owner-email/confirm', { method: 'POST', body: { token } }),
  requestStoreHubManagerRecovery: (businessId, requestedManagerEmail, code) => request(`/store-hub/businesses/${encodeURIComponent(businessId)}/manager-recovery`, {
    method: 'POST', body: { requestedManagerEmail, code },
  }),
  uploadStoreHubVerificationDocument: (businessId, file, documentType) => {
    const body = new FormData();
    body.append('documentType', documentType);
    body.append('file', file);
    return request(`/store-hub/businesses/${encodeURIComponent(businessId)}/registration/documents`, { method: 'POST', body, auth: true });
  },
  submitStoreHubRegistration: (businessId) => request(`/store-hub/businesses/${encodeURIComponent(businessId)}/registration/submit`, { method: 'POST', auth: true }),
  storeHubWorkforce: () => request('/store-hub/workforce', { auth: true, timeoutMs: 9_000 }),
  storeHubCatalog: (includeInactive = false) => request(`/store-hub/catalog${includeInactive ? '?includeInactive=true' : ''}`, { auth: true, timeoutMs: 9_000 }),
  storeHubCatalogFeePolicy: () => request('/store-hub/catalog/fee-policy', { auth: true, timeoutMs: 9_000 }),
  storeHubPayoutOverview: () => request('/store-hub/payout', { auth: true, timeoutMs: 9_000 }),
  requestStoreHubPayoutChange: (reason) => request('/store-hub/payout-change-requests', { method: 'POST', body: { reason }, auth: true }),
  storeHubPayoutChangeRequests: () => request('/store-hub/payout-change-requests', { auth: true, timeoutMs: 9_000 }),
  reviewStoreHubPayoutChange: (requestId, decision, reason) => request(`/store-hub/payout-change-requests/${encodeURIComponent(requestId)}`, { method: 'PATCH', body: { decision, reason }, auth: true }),
  submitStoreHubPayoutDestination: (data) => request('/store-hub/payout-destinations', { method: 'POST', body: data, auth: true }),
  requestStoreHubPayout: (data) => request('/store-hub/payout-requests', { method: 'POST', body: data, auth: true }),
  storeHubPayoutRequests: () => request('/store-hub/payout-requests', { auth: true, timeoutMs: 9_000 }),
  adminStoreHubPayoutRequests: (status) => request(`/admin/store-hub/payout-requests${status ? `?status=${encodeURIComponent(status)}` : ''}`, { auth: true, timeoutMs: 9_000 }),
  reviewAdminStoreHubPayoutRequest: (requestId, decision, reason) => request(`/admin/store-hub/payout-requests/${encodeURIComponent(requestId)}/review`, { method: 'PATCH', body: { decision, reason }, auth: true }),
  executeAdminStoreHubPayoutRequest: (requestId, status, externalReference, reason) => request(`/admin/store-hub/payout-requests/${encodeURIComponent(requestId)}/execute`, { method: 'PATCH', body: { status, externalReference, reason }, auth: true }),
  createStoreHubCatalogProduct: (data) => request('/store-hub/catalog', { method: 'POST', body: data, auth: true }),
  updateStoreHubCatalogProduct: (id, data) => request(`/store-hub/catalog/${encodeURIComponent(id)}`, { method: 'PUT', body: data, auth: true }),
  uploadStoreHubCatalogImages: (id, formData) => request(`/store-hub/catalog/${encodeURIComponent(id)}/images`, { method: 'POST', body: formData, auth: true }),
  setStoreHubCatalogProductStatus: (id, status) => request(`/store-hub/catalog/${encodeURIComponent(id)}/status`, { method: 'PATCH', body: { status }, auth: true }),
  inviteStoreHubWorker: (data) => request('/store-hub/workforce/invitations', { method: 'POST', body: data, auth: true }),
  setStoreHubWorkforceStatus: (relationshipId, status) => request(`/store-hub/workforce/${encodeURIComponent(relationshipId)}/status`, { method: 'PATCH', body: { status }, auth: true }),
  revokeStoreHubWorkforce: (relationshipId) => request(`/store-hub/workforce/${encodeURIComponent(relationshipId)}`, { method: 'DELETE', auth: true }),
  redeemStoreHubSetupCode: (data) => request('/store-hub/setup/redeem', { method: 'POST', body: data }),
  redeemStoreHubSetupCodeExisting: (setupCode) => request('/store-hub/setup/redeem-existing', { method: 'POST', body: { setupCode }, auth: true }),
  inviteSellerEmployee: (data) =>
    request('/auth/seller/invitations', { method: 'POST', body: data, auth: true }),
  acceptSellerInvitation: (token) =>
    request('/auth/seller/invitations/accept', { method: 'POST', body: { token }, auth: true }),
  forgotPassword: (data) => request('/auth/forgot-password', { method: 'POST', body: data }),
  resetPassword: (data) => request('/auth/reset-password', { method: 'POST', body: data }),
  me: async () => {
    // Use a direct fetch call so a 401 (stale/revoked token) resolves to null
    // instead of throwing — preventing an unhandled console error on page load.
    const token = getToken();
    const res = await fetch(buildApiUrl('/auth/me'), {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (res.status === 401) return null; // stale token — caller will clear it
    if (!res.ok) throw new Error(`/auth/me request failed with status ${res.status}`);
    return res.json();
  },
  logout: () => request('/auth/logout', { method: 'POST', auth: true }),
  requestEmailVerification: () => request('/auth/email-verification/request', { method: 'POST', auth: true }),
  verifyEmail: (token) => request('/auth/email-verification/verify', { method: 'POST', body: { token } }),
  updateProfile: (data) => request('/auth/profile', { method: 'PUT', body: data, auth: true }),
  uploadProfilePhoto: (file) => {
    const form = new FormData();
    form.append('file', file);
    return request('/auth/profile-photo', { method: 'POST', body: form, auth: true });
  },
  removeProfilePhoto: () => request('/auth/profile-photo', { method: 'DELETE', auth: true }),
  changePassword: (data) => request('/auth/password', { method: 'PUT', body: data, auth: true }),
  requestAccountDeletion: (data) =>
    request('/auth/account-deletion/request', { method: 'POST', body: data, auth: true }),
  cancelAccountDeletion: () =>
    request('/auth/account-deletion/cancel', { method: 'POST', auth: true }),
  deleteAccountNow: (data) =>
    request('/auth/account-deletion/delete-now', { method: 'POST', body: data, auth: true }),
};

export const productsAPI = {
  list: (filters = {}) => request(`/products${toQuery(filters)}`),
  detail: (id) => request(`/products/${id}`),
  reviews: (id, params = {}) => request(`/products/${id}/reviews${toQuery(params)}`),
  reviewStats: (id) => request(`/products/${id}/reviews/stats`),
};

export const commentsAPI = {
  list: (productId, params = {}) => request(`/products/${productId}/comments${toQuery(params)}`),
  create: (productId, content) => request(`/products/${productId}/comments`, { method: 'POST', body: { content }, auth: true }),
  delete: (commentId) => request(`/comments/${commentId}`, { method: 'DELETE', auth: true }),
};

export const homepageAPI = {
  content: () => request('/homepage/content'),
};

export const ordersAPI = {
  list: () => request('/orders', { auth: true }),
  detail: (id) => request(`/orders/${id}`, { auth: true }),
  getEscrow: (id) => request(`/orders/${id}/escrow`, { auth: true }),
  getTrackingMap: (id) => request(`/orders/${id}/tracking-map`, { auth: true }),
  create: (data) => request('/orders', { method: 'POST', body: data, auth: true }),
  cancel: (id) => request('/payments/cancel', { method: 'POST', body: { orderId: id }, auth: true }),
  confirmReceipt: (id) => request(`/orders/${id}/confirm-receipt`, { method: 'POST', auth: true }),
  uploadEvidence: (id, file) => {
    const form = new FormData();
    form.append('file', file);
    return request(`/orders/${id}/evidence`, { method: 'POST', body: form, auth: true });
  },
  getEvidence: (orderId) => request(`/evidence/${orderId}`, { auth: true }),
  submitReview: (orderId, data) => request(`/orders/${orderId}/review`, { method: 'POST', body: data, auth: true }),
};

export const disputesAPI = {
  list: () => request('/disputes', { auth: true }),
  create: (data) => request('/disputes', { method: 'POST', body: data, auth: true }),
  detail: (id) => request(`/disputes/${id}`, { auth: true }),
  uploadEvidence: (id, file) => {
    const form = new FormData();
    form.append('file', file);
    return request(`/disputes/${id}/evidence`, { method: 'POST', body: form, auth: true });
  },
  submitResponse: (id, data) => request(`/disputes/${id}/response`, { method: 'POST', body: data, auth: true }),
  sendMessage: (id, data) => request(`/disputes/${id}/messages`, { method: 'POST', body: data, auth: true }),
  submitAppeal: (id, data) => request(`/disputes/${id}/appeal`, { method: 'POST', body: data, auth: true })
};

export const messagesAPI = {
  listConversations: () => request('/messages/conversations', { auth: true }),
  createConversation: (data) => request('/messages/conversations', { method: 'POST', body: data, auth: true }),
  getMessages: (conversationId) => request(`/messages/conversations/${conversationId}`, { auth: true }),
  sendMessage: (conversationId, content) =>
    request(`/messages/conversations/${conversationId}`, { method: 'POST', body: { content }, auth: true }),
  updateMessage: (messageId, content) =>
    request(`/messages/${messageId}`, { method: 'PATCH', body: { content }, auth: true }),
  deleteMessage: (messageId) =>
    request(`/messages/${messageId}`, { method: 'DELETE', auth: true }),
  uploadAttachment: (conversationId, file) => {
    const form = new FormData();
    form.append('file', file);
    return request(`/messages/conversations/${conversationId}/attachments`, {
      method: 'POST',
      body: form,
      auth: true,
    });
  },
};

export const sellerAPI = {
  activateAccount: (data = {}) => request('/seller/activate', { method: 'POST', body: data, auth: true }),

  dashboard: (params = {}) => request(`/seller/dashboard${toQuery(params)}`, { auth: true }),

  wallet: () => request('/seller/wallet', { auth: true }),
  escrow: () => request('/seller/escrow', { auth: true }),
  escrowTransactions: (params = {}) => request(`/seller/escrow/transactions${toQuery(params)}`, { auth: true }),
  escrowSettlements: (params = {}) => request(`/seller/escrow/settlements${toQuery(params)}`, { auth: true }),
  escrowReport: (params = {}) => request(`/seller/reports/escrow${toQuery(params)}`, { auth: true }),

  listProducts: () => request('/seller/products', { auth: true }),
  uploadProductPhotos: (files = []) => {
    const form = new FormData();
    files.forEach((file) => form.append('files', file));
    return request('/seller/products/photos', { method: 'POST', body: form, auth: true });
  },
  createProduct: (data) => request('/seller/products', { method: 'POST', body: data, auth: true }),
  updateProduct: (id, data) => request(`/seller/products/${id}`, { method: 'PUT', body: data, auth: true }),
  setProductActive: (id, isActive) =>
    request(`/seller/products/${id}/active`, { method: 'PATCH', body: { isActive }, auth: true }),
  archiveProduct: (id) => request(`/seller/products/${id}`, { method: 'DELETE', auth: true }),
  restoreProduct: (id) => request(`/seller/products/${id}/restore`, { method: 'POST', auth: true }),

  listOrders: (filters = {}) => request(`/seller/orders${toQuery(filters)}`, { auth: true }),
  updateOrderStatus: (orderId, data) =>
    request(`/seller/orders/${orderId}/status`, { method: 'PATCH', body: data, auth: true }),
  startOrderDelivery: (orderId) =>
    request(`/seller/orders/${orderId}/delivery`, { method: 'POST', body: {}, auth: true }),

  listConversations: () => request('/seller/messages/conversations', { auth: true }),
  getConversationMessages: (conversationId) =>
    request(`/seller/messages/conversations/${conversationId}`, { auth: true }),
  sendConversationMessage: (conversationId, content) =>
    request(`/seller/messages/conversations/${conversationId}`, {
      method: 'POST',
      body: { content },
      auth: true,
    }),
  updateConversationMessage: (messageId, content) =>
    request(`/messages/${messageId}`, { method: 'PATCH', body: { content }, auth: true }),
  deleteConversationMessage: (messageId) =>
    request(`/messages/${messageId}`, { method: 'DELETE', auth: true }),
  uploadConversationAttachment: (conversationId, file) => {
    const form = new FormData();
    form.append('file', file);
    return request(`/seller/messages/conversations/${conversationId}/attachments`, {
      method: 'POST',
      body: form,
      auth: true,
    });
  },
  listCustomers: () => request('/seller/customers', { auth: true }),
  listReviews: () => request('/seller/reviews', { auth: true }),
};

export const deliveryAPI = {
  listActorTasks: () => request('/delivery/tasks', { auth: true }),
  listSellerTasks: () => request('/seller/delivery/tasks', { auth: true }),
  listEligibleDeliveryWorkers: () => request('/seller/delivery/eligible-workers', { auth: true }),
  listCapabilities: () => request('/seller/delivery/capabilities', { auth: true }),
  proposeAssignment: (taskId, body) => request(`/seller/delivery/tasks/${taskId}/assignments`, {
    method: 'POST', body, auth: true,
  }),
  activateAssignment: (assignmentId, body) => request(`/seller/delivery/assignments/${assignmentId}/activate`, {
    method: 'POST', body, auth: true,
  }),
  revokeAssignment: (assignmentId, body) => request(`/seller/delivery/assignments/${assignmentId}/revoke`, {
    method: 'POST', body, auth: true,
  }),
  cancelAssignment: (assignmentId, body) => request(`/seller/delivery/assignments/${assignmentId}/cancel`, {
    method: 'POST', body, auth: true,
  }),
  reassignTask: (taskId, body) => request(`/seller/delivery/tasks/${taskId}/reassign`, {
    method: 'POST', body, auth: true,
  }),
  acceptAssignment: (taskId, body) => request(`/delivery/tasks/${taskId}/accept`, {
    method: 'POST', body, auth: true,
  }),
  declineAssignment: (taskId, body) => request(`/delivery/tasks/${taskId}/decline`, {
    method: 'POST', body, auth: true,
  }),
  startTask: (taskId, body) => request(`/delivery/tasks/${taskId}/start`, {
    method: 'POST', body, auth: true,
  }),
  recordOutcome: (taskId, body) => request(`/delivery/tasks/${taskId}/outcome`, {
    method: 'POST', body, auth: true,
  }),
  completeTask: (taskId, body) => request(`/delivery/tasks/${taskId}/complete`, {
    method: 'POST', body, auth: true,
  }),
};

export const addressesAPI = {
  list: () => request('/addresses', { auth: true }),
  create: (data) => request('/addresses', { method: 'POST', body: data, auth: true }),
  update: (id, data) => request(`/addresses/${id}`, { method: 'PUT', body: data, auth: true }),
  remove: (id) => request(`/addresses/${id}`, { method: 'DELETE', auth: true }),
  setDefault: (id) => request(`/addresses/${id}/default`, { method: 'PATCH', auth: true }),
};

export const paymentsAPI = {
  createIntent: (orderId) => request('/payments/intent', { method: 'POST', body: { orderId }, auth: true }),
  createXendit: (orderId) => request('/payments/xendit', { method: 'POST', body: { orderId }, auth: true }),
  confirm: (data) => request('/payments/confirm', { method: 'POST', body: data, auth: true }),
  cancel: (orderId) => request('/payments/cancel', { method: 'POST', body: { orderId }, auth: true }),
};

export const healthAPI = {
  check: () => request('/health'),
};

export const currencyAPI = {
  getRates: (params = {}) => request(`/currency/rates${toQuery(params)}`),
};

export const feedbackAPI = {
  submit: (data) => request('/feedback', { method: 'POST', body: data, auth: true }),
  mine: () => request('/feedback/mine', { auth: true }),
};

export const sellerOnboardingAPI = {
  get: () => request('/seller/onboarding', { auth: true }),
  saveStep: (data) => request('/seller/onboarding', { method: 'PUT', body: data, auth: true }),
  uploadDocument: (documentType, file) => {
    const form = new FormData();
    form.append('documentType', documentType);
    form.append('file', file);
    return request('/seller/onboarding/documents', { method: 'POST', body: form, auth: true });
  },
  submit: () => request('/seller/onboarding/submit', { method: 'POST', auth: true }),
};

export const notificationsAPI = {
  list: () => request('/notifications', { auth: true }),
  unreadCount: () => request('/notifications/unread-count', { auth: true }),
  markRead: (notificationId) =>
    request(`/notifications/${notificationId}/read`, { method: 'PATCH', auth: true }),
  markAllRead: () =>
    request('/notifications/read-all', { method: 'PATCH', auth: true }),
};

export const api = {
  request,
  toQuery,
};
