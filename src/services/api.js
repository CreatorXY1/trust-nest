import { getAuthToken } from '../utils/authSession';

const API_BASE = import.meta.env.VITE_API_BASE ?? '/api';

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
  } = options;

  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;
  const finalHeaders = { ...headers };

  if (!isFormData && body !== undefined) {
    finalHeaders['Content-Type'] = finalHeaders['Content-Type'] ?? 'application/json';
  }

  if (auth) {
    const token = getToken();
    if (token) finalHeaders.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers: finalHeaders,
    body: body === undefined ? undefined : (isFormData ? body : JSON.stringify(body)),
    signal,
  });

  if (response.status === 204) return null;

  const contentType = response.headers.get('content-type') ?? '';
  let payload = null;

  if (contentType.includes('application/json')) {
    payload = await response.json().catch(() => ({}));
  } else {
    const text = await response.text().catch(() => '');
    if (text && /<!doctype html>/i.test(text)) {
      const cannotMatch = text.match(/Cannot\s+\w+\s+([^\s<]+)/i);
      payload = {
        message: cannotMatch?.[1]
          ? `API route not found: ${cannotMatch[1]}. Restart the backend server and try again.`
          : 'Server returned an HTML error page. Restart the backend server and try again.',
      };
    } else {
      payload = text ? { message: text } : {};
    }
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
  forgotPassword: (data) => request('/auth/forgot-password', { method: 'POST', body: data }),
  resetPassword: (data) => request('/auth/reset-password', { method: 'POST', body: data }),
  me: () => request('/auth/me', { auth: true }),
  logout: () => request('/auth/logout', { method: 'POST', auth: true }),
  updateProfile: (data) => request('/auth/profile', { method: 'PUT', body: data, auth: true }),
  uploadProfilePhoto: (file) => {
    const form = new FormData();
    form.append('file', file);
    return request('/auth/profile-photo', { method: 'POST', body: form, auth: true });
  },
  removeProfilePhoto: () => request('/auth/profile-photo', { method: 'DELETE', auth: true }),
  getSellerOnboarding: () => request('/auth/seller-onboarding', { auth: true }),
  updateSellerOnboarding: (data) =>
    request('/auth/seller-onboarding', { method: 'PUT', body: data, auth: true }),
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
  reviews: (id) => request(`/products/${id}/reviews`),
};

export const ordersAPI = {
  list: () => request('/orders', { auth: true }),
  detail: (id) => request(`/orders/${id}`, { auth: true }),
  getTrackingMap: (id) => request(`/orders/${id}/tracking-map`, { auth: true }),
  create: (data) => request('/orders', { method: 'POST', body: data, auth: true }),
  confirmReceipt: (id) => request(`/orders/${id}/confirm-receipt`, { method: 'POST', auth: true }),
  uploadEvidence: (id, file) => {
    const form = new FormData();
    form.append('file', file);
    return request(`/orders/${id}/evidence`, { method: 'POST', body: form, auth: true });
  },
  getEvidence: (orderId) => request(`/evidence/${orderId}`, { auth: true }),
  getQr: (id) => request(`/orders/${id}/qr`, { auth: true }),
  verifyQr: (qrPayload) => request('/orders/verify-qr', { method: 'POST', body: { qrPayload }, auth: true }),
  submitReview: (orderId, data) => request(`/orders/${orderId}/review`, { method: 'POST', body: data, auth: true }),
};

export const disputesAPI = {
  list: () => request('/disputes', { auth: true }),
  create: (data) => request('/disputes', { method: 'POST', body: data, auth: true }),
  detail: (id) => request(`/disputes/${id}`, { auth: true }),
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

  dashboard: () => request('/seller/dashboard', { auth: true }),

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
    return request(`/messages/conversations/${conversationId}/attachments`, {
      method: 'POST',
      body: form,
      auth: true,
    });
  },
};

export const resellerAPI = {
  dashboard: () => request('/reseller/dashboard', { auth: true }),

  listProducts: () => request('/reseller/products', { auth: true }),
  uploadProductPhotos: (files = []) => {
    const form = new FormData();
    files.forEach((file) => form.append('files', file));
    return request('/reseller/products/photos', { method: 'POST', body: form, auth: true });
  },
  createProduct: (data) => request('/reseller/products', { method: 'POST', body: data, auth: true }),
  updateProduct: (id, data) => request(`/reseller/products/${id}`, { method: 'PUT', body: data, auth: true }),
  setProductActive: (id, isActive) =>
    request(`/reseller/products/${id}/active`, { method: 'PATCH', body: { isActive }, auth: true }),
  archiveProduct: (id) => request(`/reseller/products/${id}`, { method: 'DELETE', auth: true }),
  restoreProduct: (id) => request(`/reseller/products/${id}/restore`, { method: 'POST', auth: true }),

  listOrders: (filters = {}) => request(`/reseller/orders${toQuery(filters)}`, { auth: true }),
  updateOrderStatus: (orderId, data) =>
    request(`/reseller/orders/${orderId}/status`, { method: 'PATCH', body: data, auth: true }),

  listConversations: () => request('/reseller/messages/conversations', { auth: true }),
  getConversationMessages: (conversationId) =>
    request(`/reseller/messages/conversations/${conversationId}`, { auth: true }),
  sendConversationMessage: (conversationId, content) =>
    request(`/reseller/messages/conversations/${conversationId}`, {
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
    return request(`/messages/conversations/${conversationId}/attachments`, {
      method: 'POST',
      body: form,
      auth: true,
    });
  },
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
  confirm: (data) => request('/payments/confirm', { method: 'POST', body: data, auth: true }),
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

export const tradingAPI = {
  listPosts: (filters = {}) => request(`/trading/posts${toQuery(filters)}`),
  getPost: (id) => request(`/trading/posts/${id}`, { auth: true }),
  listConversations: () => request('/trading/conversations', { auth: true }),
  createPost: (data) => request('/trading/posts', { method: 'POST', body: data, auth: true }),
  updatePost: (id, data) => request(`/trading/posts/${id}`, { method: 'PUT', body: data, auth: true }),
  deletePost: (id) => request(`/trading/posts/${id}`, { method: 'DELETE', auth: true }),
  markSold: (id) => request(`/trading/posts/${id}/status`, { method: 'PATCH', body: { status: 'sold' }, auth: true }),
  myPosts: () => request('/trading/my-posts', { auth: true }),
  addComment: (postId, content) => request(`/trading/posts/${postId}/comments`, { method: 'POST', body: { content }, auth: true }),
  replyComment: (postId, commentId, content) => request(`/trading/posts/${postId}/comments/${commentId}/reply`, { method: 'POST', body: { content }, auth: true }),
  startChat: (postId) => request('/trading/chat', { method: 'POST', body: { post_id: postId }, auth: true }),
  getChatMessages: (conversationId) => request(`/trading/chat/${conversationId}`, { auth: true }),
  sendChatMessage: (conversationId, content) => request(`/trading/chat/${conversationId}/message`, { method: 'POST', body: { content }, auth: true }),
  submitTradeOffer: (conversationId, offerData) => request(`/trading/chat/${conversationId}/offer`, { method: 'POST', body: offerData, auth: true }),
  respondToOffer: (conversationId, offerId, accepted) => request(`/trading/chat/${conversationId}/offer/${offerId}`, { method: 'PATCH', body: { accepted }, auth: true }),
  selectContract: (conversationId, contractType) =>
    request(`/trading/chat/${conversationId}/contract`, {
      method: 'POST',
      body: { contract_type: contractType },
      auth: true,
    }),
  selectInspectionBranch: (conversationId, branchId) =>
    request(`/trading/chat/${conversationId}/inspection-branch`, {
      method: 'POST',
      body: { branch_id: branchId },
      auth: true,
    }),
  selectPaymentMethod: (conversationId, paymentMethod) =>
    request(`/trading/chat/${conversationId}/payment-method`, {
      method: 'POST',
      body: { payment_method: paymentMethod },
      auth: true,
    }),
  selectFulfillmentMethod: (conversationId, fulfillmentMethod) =>
    request(`/trading/chat/${conversationId}/fulfillment`, {
      method: 'POST',
      body: { fulfillment_method: fulfillmentMethod },
      auth: true,
    }),
  listOrders: () => request('/trading/orders', { auth: true }),
  createPaymentIntent: (transactionId) => request('/trading/payment/intent', { method: 'POST', body: { transaction_id: transactionId }, auth: true }),
  confirmReceipt: (transactionId) => request('/trading/payment/confirm-receipt', { method: 'POST', body: { transaction_id: transactionId }, auth: true }),
  uploadPostMedia: (files) => {
    const form = new FormData();
    files.forEach((f) => form.append('files', f));
    return request('/trading/posts/media', { method: 'POST', body: form, auth: true });
  },
};

export const api = {
  request,
  toQuery,
};
