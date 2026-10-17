'use strict';

class EscrowController {
    constructor({ escrowService, formatError, toInteger, io }) {
        this.escrowService = escrowService;
        this.formatError = formatError;
        this.toInteger = toInteger;
        this.io = io;
    }

    getSellerEscrow = async (req, res) => {
        try {
            const data = await this.escrowService.loadSellerEscrow(req.sellerResourceOwnerId ?? req.user.id);
            return res.json(data);
        } catch (err) {
            console.error('[SellerEscrow]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to load seller escrow' });
        }
    };

    getSellerEscrowTransactions = async (req, res) => {
        try {
            const data = await this.escrowService.loadSellerEscrowTransactions(req.sellerResourceOwnerId ?? req.user.id, req.query);
            return res.json(data);
        } catch (err) {
            console.error('[SellerEscrowTransactions]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to load escrow transactions' });
        }
    };

    getSellerEscrowSettlements = async (req, res) => {
        try {
            const data = await this.escrowService.loadSellerEscrowSettlements(req.sellerResourceOwnerId ?? req.user.id, req.query);
            return res.json(data);
        } catch (err) {
            console.error('[SellerEscrowSettlements]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to load settlements' });
        }
    };

    getSellerEscrowReports = async (req, res) => {
        try {
            const data = await this.escrowService.loadSellerEscrowReports(req.sellerResourceOwnerId ?? req.user.id, String(req.query.month ?? '').trim());
            return res.json(data);
        } catch (err) {
            console.error('[SellerEscrowReports]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to load escrow report' });
        }
    };

    getAdminEscrowOverview = async (req, res) => {
        try {
            const overview = await this.escrowService.loadAdminEscrowOverview();
            return res.json({ overview });
        } catch (err) {
            console.error('[AdminEscrowOverview]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to load escrow overview' });
        }
    };

    getAdminEscrowLedger = async (req, res) => {
        try {
            const data = await this.escrowService.loadAdminEscrowLedger(req.query);
            return res.json(data);
        } catch (err) {
            console.error('[AdminEscrowLedger]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to load escrow ledger' });
        }
    };

    getAdminEscrowSettlements = async (req, res) => {
        try {
            const data = await this.escrowService.loadAdminSettlements(req.query);
            return res.json(data);
        } catch (err) {
            console.error('[AdminEscrowSettlements]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to load settlements' });
        }
    };

    getAdminEscrowMonitoring = async (req, res) => {
        try {
            const monitoring = await this.escrowService.loadAdminEscrowMonitoring();
            return res.json({ monitoring });
        } catch (err) {
            console.error('[AdminEscrowMonitoring]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to load escrow monitoring' });
        }
    };

    getAdminEscrowAudit = async (req, res) => {
        try {
            const limit = Math.min(Math.max(this.toInteger(req.query.limit, 200), 1), 500);
            const data = await this.escrowService.loadAdminEscrowAudit(limit);
            return res.json(data);
        } catch (err) {
            console.error('[AdminEscrowAudit]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to load audit trail' });
        }
    };

    postAdminEscrowRelease = async (req, res) => {
        const { orderId, sellerId, reason } = req.body ?? {};
        try {
            const result = await this.escrowService.releaseOrderEscrowFromAdmin({
                orderId,
                sellerId,
                reason,
                userId: req.user.id,
                ip: req.ip,
                userAgent: req.get('user-agent'),
            });
            this.io?.to(`order:${orderId}`).emit('order:updated', { orderId, status: result.orderStatus });
            return res.json(result);
        } catch (err) {
            console.error('[AdminEscrowRelease]', this.formatError(err));
            return res.status(400).json({ message: err.message || 'Failed to release escrow' });
        }
    };

    postAdminEscrowRefund = async (req, res) => {
        const { orderId, sellerId, reason } = req.body ?? {};
        try {
            const result = await this.escrowService.refundEscrowFromAdmin({
                orderId,
                sellerId,
                reason,
                userId: req.user.id,
                ip: req.ip,
                userAgent: req.get('user-agent'),
            });
            return res.json(result);
        } catch (err) {
            console.error('[AdminEscrowRefund]', this.formatError(err));
            return res.status(400).json({ message: err.message || 'Failed to refund escrow' });
        }
    };

    postAdminEscrowPartialRefund = async (req, res) => {
        const { orderId, sellerId, amount, reason } = req.body ?? {};
        try {
            const result = await this.escrowService.partialRefundEscrowFromAdmin({
                orderId,
                sellerId,
                amount,
                reason,
                userId: req.user.id,
                ip: req.ip,
                userAgent: req.get('user-agent'),
            });
            return res.json(result);
        } catch (err) {
            console.error('[AdminEscrowPartialRefund]', this.formatError(err));
            return res.status(400).json({ message: err.message || 'Failed to partially refund escrow' });
        }
    };

    postAdminEscrowFreeze = async (req, res) => {
        const { orderId, sellerId, reason } = req.body ?? {};
        try {
            const result = await this.escrowService.freezeEscrowFromAdmin({
                orderId,
                sellerId,
                reason,
                userId: req.user.id,
                ip: req.ip,
                userAgent: req.get('user-agent'),
            });
            return res.json(result);
        } catch (err) {
            console.error('[AdminEscrowFreeze]', this.formatError(err));
            return res.status(400).json({ message: err.message || 'Failed to freeze escrow' });
        }
    };

    postAdminEscrowAdjustment = async (req, res) => {
        const { orderId, sellerId, amount, direction, reason } = req.body ?? {};
        try {
            const result = await this.escrowService.adjustEscrowFromAdmin({
                orderId,
                sellerId,
                amount,
                direction,
                reason,
                userId: req.user.id,
                ip: req.ip,
                userAgent: req.get('user-agent'),
            });
            return res.json(result);
        } catch (err) {
            console.error('[AdminEscrowAdjustment]', this.formatError(err));
            return res.status(400).json({ message: err.message || 'Failed to adjust escrow' });
        }
    };

    getAdminEscrowReports = async (req, res) => {
        try {
            const data = await this.escrowService.loadAdminEscrowReports(String(req.query.month ?? '').trim());
            return res.json(data);
        } catch (err) {
            console.error('[AdminEscrowReports]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to load escrow report' });
        }
    };
}

module.exports = { EscrowController };
