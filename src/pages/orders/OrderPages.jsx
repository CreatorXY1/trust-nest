import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useSocket } from '../../context/SocketContext';
import { useCurrency } from '../../context/CurrencyContext';
import Button from '../../components/ui/Button';
import Input, { Textarea } from '../../components/ui/Input';
import Badge from '../../components/ui/Badge';
import Spinner from '../../components/ui/Spinner';
import { disputesAPI, ordersAPI, tradingAPI } from '../../services/api';
import { socketEvents } from '../../services/socket';
import {
  date,
  dateTime,
  getOrderStatus,
  getTrackingStep,
  TRACKING_STEPS,
} from '../../utils/formatters';

function StatusBadge({ status }) {
  const display = getOrderStatus(status);
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${display.bg} ${display.color} ${display.border}`}
    >
      {display.label}
    </span>
  );
}

function normalizeItemProductId(item) {
  return item.product_id ?? item.productId ?? '';
}

function parseShippingAddress(order) {
  const raw = order?.shipping_address ?? order?.shippingAddress;
  if (!raw) return null;
  if (typeof raw === 'string') {
    try { return JSON.parse(raw); }
    catch { return null; }
  }
  return raw;
}

function buildMapEmbedUrl(point) {
  const lat = Number(point?.latitude);
  const lon = Number(point?.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return '';
  const latSpan = 0.04;
  const lonSpan = 0.04;
  const bbox = [
    lon - lonSpan,
    lat - latSpan,
    lon + lonSpan,
    lat + latSpan,
  ].map((value) => value.toFixed(6)).join(',');
  return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${lat.toFixed(6)}%2C${lon.toFixed(6)}`;
}

export function OrderListPage() {
  const { formatAmount, formatRaw } = useCurrency();
  const [orders, setOrders] = useState([]);
  const [tradeOrders, setTradeOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  useEffect(() => {
    let ignore = false;

    async function loadOrders() {
      try {
        setLoading(true);
        setError('');
        const [productData, tradeData] = await Promise.all([
          ordersAPI.list(),
          tradingAPI.listOrders().catch(() => ({ orders: [] })),
        ]);
        if (!ignore) {
          setOrders(productData.orders ?? []);
          setTradeOrders(tradeData.orders ?? []);
        }
      } catch (err) {
        if (!ignore) setError(err.message ?? 'Failed to load orders.');
      } finally {
        if (!ignore) setLoading(false);
      }
    }

    loadOrders();
    return () => { ignore = true; };
  }, []);

  const filteredOrders = useMemo(() => {
    if (statusFilter === 'ALL') return orders;
    return orders.filter((order) => order.status === statusFilter);
  }, [orders, statusFilter]);

  const uniqueStatuses = useMemo(
    () => ['ALL', ...Array.from(new Set(orders.map((order) => order.status).filter(Boolean)))],
    [orders]
  );

  return (
    <div className="space-y-5 pb-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-display font-bold">My Orders</h1>
          <p className="text-slate-muted">Track escrow status and delivery progress for each purchase.</p>
        </div>
        <Link to="/products">
          <Button variant="outline">Continue Shopping</Button>
        </Link>
      </div>

      <div className="flex flex-wrap gap-2">
        {uniqueStatuses.map((status) => (
          <button
            key={status}
            type="button"
            className={`px-3 py-1.5 text-sm rounded-lg border transition-colors ${statusFilter === status
              ? 'border-gold-400/60 bg-gold-400/10 text-gold-300'
              : 'border-navy-400/30 bg-navy-700/60 text-slate-muted hover:text-slate-text'
              }`}
            onClick={() => setStatusFilter(status)}
          >
            {status === 'ALL' ? 'All' : getOrderStatus(status).label}
          </button>
        ))}
      </div>

      {loading && (
        <div className="min-h-[30vh] flex items-center justify-center">
          <Spinner size="lg" />
        </div>
      )}

      {!loading && error && (
        <div className="glass rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">
          {error}
        </div>
      )}

      {!loading && !error && tradeOrders.length > 0 && (
        <section className="space-y-3">
          <div>
            <h2 className="text-xl font-display font-semibold">Trader Agreements</h2>
            <p className="text-sm text-slate-muted">Track contracts, inspection updates, payment choices, and handover decisions from the trading chat flow.</p>
          </div>

          {tradeOrders.map((order) => (
            <article key={order.id} className="glass rounded-2xl border border-navy-400/30 p-4 md:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  {order.item?.primary_image ? (
                    <img src={order.item.primary_image} alt={order.item.title} className="w-14 h-14 rounded-xl object-cover" />
                  ) : (
                    <div className="w-14 h-14 rounded-xl bg-navy-700 flex items-center justify-center">
                      <svg className="w-6 h-6 text-slate-muted" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159" />
                      </svg>
                    </div>
                  )}
                  <div>
                    <p className="font-semibold text-slate-text">{order.item?.title || 'Trading item'}</p>
                    <p className="text-sm text-slate-muted">Seller: {order.seller_name}</p>
                    <p className="text-sm text-gold-300 font-semibold mt-1">{formatRaw(order.item?.price ?? 0, order.item?.currency ?? 'PHP')}</p>
                  </div>
                </div>
                <StatusBadge status={order.status} />
              </div>

              <div className="grid gap-3 md:grid-cols-3 mt-4 text-sm">
                <div>
                  <p className="text-slate-dim">Contract</p>
                  <p>{order.contract_type ? `Contract ${order.contract_type}` : 'Pending'}</p>
                </div>
                <div>
                  <p className="text-slate-dim">Payment</p>
                  <p>{order.selected_payment_method ? order.selected_payment_method.replaceAll('_', ' ') : 'Waiting for buyer'}</p>
                </div>
                <div>
                  <p className="text-slate-dim">Handover</p>
                  <p>{order.fulfillment_method ? order.fulfillment_method.replaceAll('_', ' ') : 'Waiting for trader match'}</p>
                </div>
              </div>

              {order.inspection?.branch && (
                <div className="mt-4 rounded-xl border border-navy-400/20 bg-navy-800/50 p-3 text-sm">
                  <p className="font-medium text-slate-text">Inspection Branch</p>
                  <p className="text-slate-muted">{order.inspection.branch.name}</p>
                  <p className="text-slate-dim">{order.inspection.branch.address || order.inspection.branch.city}</p>
                  {order.inspection.deadline_at && (
                    <p className="text-xs text-orange-300 mt-2">Seller deadline: {dateTime(order.inspection.deadline_at)}</p>
                  )}
                  {order.inspection.note && (
                    <p className="text-xs text-slate-muted mt-2">Inspection note: {order.inspection.note}</p>
                  )}
                </div>
              )}

              <div className="mt-4 flex flex-wrap gap-2">
                {order.conversation_id && (
                  <Link to={`/messages?conversation=${encodeURIComponent(order.conversation_id)}`}>
                    <Button variant="secondary" size="sm">Open Trader Chat</Button>
                  </Link>
                )}
                {order.contract_pdf_url && (
                  <a href={order.contract_pdf_url} target="_blank" rel="noreferrer">
                    <Button variant="outline" size="sm">Download Contract</Button>
                  </a>
                )}
              </div>
            </article>
          ))}
        </section>
      )}

      {!loading && !error && filteredOrders.length === 0 && tradeOrders.length === 0 && (
        <div className="glass rounded-2xl border border-navy-400/30 p-8 text-center">
          <h2 className="text-xl font-display font-semibold mb-2">No orders yet</h2>
          <p className="text-slate-muted mb-5">Your purchases will appear here after checkout.</p>
          <Link to="/products">
            <Button>Browse Products</Button>
          </Link>
        </div>
      )}

      {!loading && !error && filteredOrders.length > 0 && (
        <div className="space-y-3">
          {filteredOrders.map((order) => (
            <article key={order.id} className="glass rounded-2xl border border-navy-400/30 p-4 md:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs text-slate-dim">Order ID</p>
                  <p className="font-semibold">{order.id}</p>
                </div>
                <StatusBadge status={order.status} />
              </div>

              <div className="grid gap-3 md:grid-cols-3 mt-4 text-sm">
                <div>
                  <p className="text-slate-dim">Date</p>
                  <p>{date(order.created_at)}</p>
                </div>
                <div>
                  <p className="text-slate-dim">Items</p>
                  <p className="line-clamp-2">
                    {(order.items ?? []).map((item) => item.name).join(', ') || 'No items'}
                  </p>
                </div>
                <div>
                  <p className="text-slate-dim">Total</p>
                  <p className="font-semibold text-slate-text">{formatAmount(order.total)}</p>
                </div>
              </div>

              <div className="mt-4">
                <Link to={`/orders/${order.id}`}>
                  <Button variant="secondary" size="sm">View Details</Button>
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

export function OrderDetailPage() {
  const { formatAmount, formatRaw } = useCurrency();
  const { id } = useParams();
  const location = useLocation();
  const { socket } = useSocket() ?? {};

  const [order, setOrder] = useState(null);
  const [evidenceFiles, setEvidenceFiles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [qrData, setQrData] = useState('');
  const [disputeDescription, setDisputeDescription] = useState('');
  const [reviewForm, setReviewForm] = useState({
    productId: '',
    rating: 5,
    body: '',
  });
  const [feedback, setFeedback] = useState('');
  const [trackingMap, setTrackingMap] = useState(null);
  const [trackingMapLoading, setTrackingMapLoading] = useState(false);

  const loadOrder = useCallback(async () => {
    const data = await ordersAPI.detail(id);
    setOrder(data.order);
  }, [id]);

  const loadEvidence = useCallback(async () => {
    try {
      const data = await ordersAPI.getEvidence(id);
      setEvidenceFiles(data.files ?? []);
    } catch {
      setEvidenceFiles([]);
    }
  }, [id]);

  const loadTrackingMap = useCallback(async () => {
    try {
      setTrackingMapLoading(true);
      const data = await ordersAPI.getTrackingMap(id);
      setTrackingMap(data.trackingMap ?? null);
    } catch {
      setTrackingMap(null);
    } finally {
      setTrackingMapLoading(false);
    }
  }, [id]);

  useEffect(() => {
    let ignore = false;

    async function bootstrap() {
      try {
        setLoading(true);
        setError('');
        const [orderData, evidenceData, trackingMapData] = await Promise.all([
          ordersAPI.detail(id),
          ordersAPI.getEvidence(id).catch(() => ({ files: [] })),
          ordersAPI.getTrackingMap(id).catch(() => ({ trackingMap: null })),
        ]);

        if (ignore) return;
        setOrder(orderData.order);
        setEvidenceFiles(evidenceData.files ?? []);
        setTrackingMap(trackingMapData.trackingMap ?? null);
      } catch (err) {
        if (!ignore) setError(err.message ?? 'Failed to load order details.');
      } finally {
        if (!ignore) setLoading(false);
      }
    }

    bootstrap();
    return () => { ignore = true; };
  }, [id]);

  useEffect(() => {
    if (!order?.items?.length || reviewForm.productId) return;
    setReviewForm((prev) => ({
      ...prev,
      productId: normalizeItemProductId(order.items[0]),
    }));
  }, [order, reviewForm.productId]);

  useEffect(() => {
    if (!socket || !id) return;

    socketEvents.joinOrder(id);

    const handleOrderUpdate = async (payload) => {
      if (payload?.orderId !== id) return;
      await loadOrder();
      await loadTrackingMap();
      setFeedback(`Order status updated to ${getOrderStatus(payload.status).label}.`);
    };

    socket.on('order:updated', handleOrderUpdate);
    return () => {
      socket.off('order:updated', handleOrderUpdate);
    };
  }, [socket, id, loadOrder, loadTrackingMap]);

  async function handleConfirmReceipt() {
    try {
      setActionLoading(true);
      setError('');
      await ordersAPI.confirmReceipt(id);
      await loadOrder();
      await loadTrackingMap();
      setFeedback('Receipt confirmed. The order is now marked as completed.');
    } catch (err) {
      setError(err.message ?? 'Failed to confirm receipt.');
    } finally {
      setActionLoading(false);
    }
  }

  async function handleCreateDispute(event) {
    event.preventDefault();
    if (!disputeDescription.trim()) {
      setError('Please describe the issue before opening a dispute.');
      return;
    }
    try {
      setActionLoading(true);
      setError('');
      await disputesAPI.create({ orderId: id, description: disputeDescription.trim() });
      setDisputeDescription('');
      await loadOrder();
      await loadTrackingMap();
      setFeedback('Dispute opened successfully. Funds are now frozen for review.');
    } catch (err) {
      setError(err.message ?? 'Failed to open dispute.');
    } finally {
      setActionLoading(false);
    }
  }

  async function handleEvidenceUpload(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      setUploading(true);
      await ordersAPI.uploadEvidence(id, file);
      await loadEvidence();
      setFeedback('Evidence uploaded successfully.');
    } catch (err) {
      setError(err.message ?? 'Failed to upload evidence.');
    } finally {
      setUploading(false);
      event.target.value = '';
    }
  }

  async function handleGenerateQr() {
    try {
      const data = await ordersAPI.getQr(id);
      setQrData(data.qrData ?? '');
    } catch (err) {
      setError(err.message ?? 'Failed to generate QR payload.');
    }
  }

  async function handleVerifyQr() {
    if (!qrData) return;
    try {
      await ordersAPI.verifyQr(qrData);
      await loadOrder();
      await loadTrackingMap();
      setFeedback('QR payload verified. Order moved to handover verified status.');
    } catch (err) {
      setError(err.message ?? 'QR verification failed.');
    }
  }

  async function handleSubmitReview(event) {
    event.preventDefault();
    if (!reviewForm.productId) {
      setError('Select a product to review.');
      return;
    }
    try {
      setActionLoading(true);
      setError('');
      await ordersAPI.submitReview(id, {
        productId: reviewForm.productId,
        rating: Number(reviewForm.rating),
        body: reviewForm.body.trim(),
      });
      setReviewForm((prev) => ({ ...prev, body: '' }));
      setFeedback('Review submitted successfully.');
    } catch (err) {
      setError(err.message ?? 'Failed to submit review.');
    } finally {
      setActionLoading(false);
    }
  }

  const shippingAddress = parseShippingAddress(order);
  const currentStep = getTrackingStep(order?.status ?? '');
  const canConfirmReceipt = ['DELIVERED', 'HANDOVER_VERIFIED'].includes(order?.status);
  const canOpenDispute = !['DISPUTED', 'COMPLETED', 'CANCELLED', 'REFUNDED'].includes(order?.status);
  const latestTrackingPoint = trackingMap?.latestPoint ?? trackingMap?.points?.[trackingMap?.points?.length - 1] ?? null;
  const trackingMapEmbedUrl = useMemo(
    () => buildMapEmbedUrl(latestTrackingPoint),
    [latestTrackingPoint]
  );

  if (loading) {
    return (
      <div className="min-h-[40vh] flex items-center justify-center">
        <Spinner size="lg" />
      </div>
    );
  }

  if (error && !order) {
    return (
      <div className="glass rounded-2xl border border-red-500/30 bg-red-500/10 p-6">
        <p className="text-red-300">{error}</p>
        <div className="mt-4">
          <Link to="/orders">
            <Button variant="secondary">Back to Orders</Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm text-slate-dim">Order ID</p>
          <h1 className="text-3xl font-display font-bold">{order.id}</h1>
        </div>
        <StatusBadge status={order.status} />
      </div>

      {(location.state?.newOrder || feedback) && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-300">
          {feedback || 'Order placed successfully. Payment is now secured in escrow.'}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">
          {error}
        </div>
      )}

      <section className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <div className="space-y-5">
          <article className="glass rounded-2xl border border-navy-400/30 p-5">
            <h2 className="text-xl font-display font-semibold mb-4">Items</h2>
            <div className="space-y-3">
              {(order.items ?? []).map((item) => (
                <div key={item.id} className="rounded-xl border border-navy-400/20 bg-navy-800/50 p-4 flex gap-3">
                  <div className="w-16 h-16 rounded-lg overflow-hidden bg-navy-700 flex-shrink-0">
                    {item.images?.[0] ? (
                      <img src={item.images[0]} alt={item.name} className="w-full h-full object-cover" />
                    ) : null}
                  </div>
                  <div className="flex-1">
                    <p className="font-medium">{item.name}</p>
                    <p className="text-xs text-slate-dim">Seller: {item.seller_name}</p>
                    <p className="text-sm text-slate-muted mt-1">
                      Qty: {item.quantity} x {formatRaw(item.price)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </article>

          <article className="glass rounded-2xl border border-navy-400/30 p-5">
            <h2 className="text-xl font-display font-semibold mb-4">Tracking Timeline</h2>
            <div className="space-y-3">
              {TRACKING_STEPS.map((step, index) => {
                const stepStatus = getOrderStatus(step);
                const isActive = index === currentStep;
                const isComplete = index <= currentStep;

                return (
                  <div key={step} className="flex items-start gap-3">
                    <div className={`mt-1 w-2.5 h-2.5 rounded-full ${isComplete ? 'bg-gold-400' : 'bg-navy-300'}`} />
                    <div>
                      <p className={`text-sm font-medium ${isActive ? 'text-gold-300' : 'text-slate-text'}`}>
                        {stepStatus.label}
                      </p>
                      <p className="text-xs text-slate-dim">{step.replaceAll('_', ' ')}</p>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="section-divider my-4" />

            <div className="space-y-3">
              {(order.tracking ?? []).map((entry) => (
                <div key={entry.id} className="rounded-lg border border-navy-400/20 bg-navy-800/50 px-3 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium">{getOrderStatus(entry.status).label}</p>
                    <p className="text-xs text-slate-dim">{dateTime(entry.created_at)}</p>
                  </div>
                  <p className="text-sm text-slate-muted">{entry.note}</p>
                </div>
              ))}
            </div>

            <div className="section-divider my-4" />

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">Delivery Map</h3>
                <button
                  type="button"
                  onClick={loadTrackingMap}
                  disabled={trackingMapLoading}
                  className="text-xs px-2.5 py-1.5 rounded-lg border border-navy-400/30 bg-navy-700/60 text-slate-muted hover:text-slate-text disabled:opacity-60"
                >
                  {trackingMapLoading ? 'Refreshing...' : 'Refresh Map'}
                </button>
              </div>

              {trackingMapEmbedUrl ? (
                <div className="overflow-hidden rounded-xl border border-navy-400/30 bg-navy-900/70">
                  <iframe
                    title="Delivery tracking map"
                    src={trackingMapEmbedUrl}
                    className="h-64 w-full"
                    loading="lazy"
                  />
                </div>
              ) : (
                <div className="rounded-xl border border-navy-400/20 bg-navy-800/50 p-4 text-sm text-slate-muted">
                  Map location will appear once tracking points are available.
                </div>
              )}

              {latestTrackingPoint ? (
                <div className="rounded-xl border border-navy-400/20 bg-navy-800/50 p-3 text-xs text-slate-dim space-y-1">
                  <p><span className="text-slate-muted">Latest:</span> {latestTrackingPoint.label || latestTrackingPoint.status}</p>
                  <p><span className="text-slate-muted">Status:</span> {getOrderStatus(latestTrackingPoint.status).label}</p>
                  <p><span className="text-slate-muted">Coordinates:</span> {Number(latestTrackingPoint.latitude).toFixed(6)}, {Number(latestTrackingPoint.longitude).toFixed(6)}</p>
                  <p><span className="text-slate-muted">Updated:</span> {dateTime(latestTrackingPoint.createdAt || latestTrackingPoint.created_at)}</p>
                </div>
              ) : null}
            </div>
          </article>

          <article className="glass rounded-2xl border border-navy-400/30 p-5">
            <h2 className="text-xl font-display font-semibold mb-4">Evidence Upload</h2>
            <div className="flex flex-wrap items-center gap-3 mb-4">
              <label className="inline-flex items-center gap-2">
                <input
                  type="file"
                  onChange={handleEvidenceUpload}
                  disabled={uploading}
                  className="text-sm text-slate-muted"
                />
              </label>
              {uploading ? <span className="text-sm text-slate-muted">Uploading...</span> : null}
            </div>
            {evidenceFiles.length === 0 ? (
              <p className="text-sm text-slate-muted">No evidence uploaded yet.</p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {evidenceFiles.map((file) => (
                  <a
                    key={file.id}
                    href={file.file_url}
                    target="_blank"
                    rel="noreferrer"
                    className="block rounded-lg border border-navy-400/20 bg-navy-800/50 p-3 hover:border-gold-400/40"
                  >
                    <p className="text-sm font-medium">{file.file_type === 'video' ? 'Video Evidence' : 'Image Evidence'}</p>
                    <p className="text-xs text-slate-dim">{date(file.created_at)}</p>
                  </a>
                ))}
              </div>
            )}
          </article>
        </div>

        <aside className="space-y-5">
          <article className="glass rounded-2xl border border-navy-400/30 p-5">
            <h2 className="text-xl font-display font-semibold mb-4">Summary</h2>
            <div className="space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-muted">Subtotal</span>
                <span className="text-slate-text">{formatRaw(order.subtotal)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-muted">Shipping</span>
                <span className="text-slate-text">{formatRaw(order.shipping)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-muted">Escrow fee</span>
                <span className="text-slate-text">{formatRaw(order.escrow_fee ?? order.escrowFee ?? 0)}</span>
              </div>
              <div className="section-divider my-2" />
              <div className="flex items-center justify-between text-base font-semibold">
                <span>Total</span>
                <span className="text-slate-text">{formatRaw(order.total)}</span>
              </div>
            </div>
            <p className="text-xs text-slate-dim mt-4">Placed on {dateTime(order.created_at)}</p>
          </article>

          <article className="glass rounded-2xl border border-navy-400/30 p-5 space-y-3">
            <h2 className="text-xl font-display font-semibold">Actions</h2>
            {canConfirmReceipt && (
              <Button fullWidth loading={actionLoading} onClick={handleConfirmReceipt}>
                Confirm Receipt
              </Button>
            )}
            {canOpenDispute && (
              <form onSubmit={handleCreateDispute} className="space-y-2">
                <Textarea
                  placeholder="Describe the issue to open a dispute..."
                  value={disputeDescription}
                  onChange={(event) => setDisputeDescription(event.target.value)}
                />
                <Button type="submit" variant="danger" fullWidth loading={actionLoading}>
                  Open Dispute
                </Button>
              </form>
            )}
            <Button type="button" variant="secondary" fullWidth onClick={handleGenerateQr}>
              Generate QR Payload
            </Button>
            {qrData && (
              <div className="rounded-lg bg-navy-800/60 border border-navy-400/20 p-3 space-y-2">
                <Input value={qrData} readOnly />
                <Button type="button" variant="outline" fullWidth onClick={handleVerifyQr}>
                  Verify Payload (Test)
                </Button>
              </div>
            )}
          </article>

          {order.status === 'COMPLETED' && (
            <article className="glass rounded-2xl border border-navy-400/30 p-5">
              <h2 className="text-xl font-display font-semibold mb-3">Leave a Review</h2>
              <form onSubmit={handleSubmitReview} className="space-y-3">
                <label className="text-sm text-slate-muted block">
                  Product
                  <select
                    className="form-input mt-1"
                    value={reviewForm.productId}
                    onChange={(event) => setReviewForm((prev) => ({ ...prev, productId: event.target.value }))}
                  >
                    {(order.items ?? []).map((item) => (
                      <option key={item.id} value={normalizeItemProductId(item)}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-sm text-slate-muted block">
                  Rating
                  <select
                    className="form-input mt-1"
                    value={reviewForm.rating}
                    onChange={(event) => setReviewForm((prev) => ({ ...prev, rating: Number(event.target.value) }))}
                  >
                    {[5, 4, 3, 2, 1].map((value) => (
                      <option key={value} value={value}>{value} Star{value > 1 ? 's' : ''}</option>
                    ))}
                  </select>
                </label>
                <Textarea
                  placeholder="Share your experience..."
                  value={reviewForm.body}
                  onChange={(event) => setReviewForm((prev) => ({ ...prev, body: event.target.value }))}
                />
                <Button type="submit" fullWidth loading={actionLoading}>Submit Review</Button>
              </form>
            </article>
          )}

          {shippingAddress && (
            <article className="glass rounded-2xl border border-navy-400/30 p-5">
              <h2 className="text-xl font-display font-semibold mb-3">Shipping Address</h2>
              <p className="text-sm">{shippingAddress.fullName || shippingAddress.full_name}</p>
              <p className="text-sm text-slate-muted">{shippingAddress.phone}</p>
              <p className="text-sm text-slate-dim mt-1">
                {shippingAddress.line1}
                {shippingAddress.line2 ? `, ${shippingAddress.line2}` : ''}
                {`, ${shippingAddress.city}, ${shippingAddress.province} ${shippingAddress.zip}, ${shippingAddress.country}`}
              </p>
            </article>
          )}

          <div>
            <Link to="/orders">
              <Button variant="ghost" fullWidth>Back to Orders</Button>
            </Link>
          </div>
        </aside>
      </section>
    </div>
  );
}
