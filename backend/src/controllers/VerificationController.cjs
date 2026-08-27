'use strict';

const { VerificationServiceError } = require('../services/VerificationService.cjs');

function sellerResourceOwnerId(req) {
    return req.sellerResourceOwnerId ?? req.user.id;
}

class VerificationController {
    constructor({ verificationService, formatError, toInteger }) {
        this.verificationService = verificationService;
        this.formatError = formatError;
        this.toInteger = toInteger;
    }

    submitVerification = async (req, res) => {
        try {
            const result = await this.verificationService.submitVerification({
                sellerId: sellerResourceOwnerId(req),
                data: req.body,
            });
            return res.status(201).json({ success: true, verification: result });
        } catch (err) {
            if (err instanceof VerificationServiceError) {
                return res.status(err.status).json({ success: false, message: err.message });
            }
            console.error('[VerificationController] submitVerification error:', this.formatError(err));
            return res.status(500).json({ success: false, message: 'Failed to submit verification' });
        }
    };

    getVerificationStatus = async (req, res) => {
        try {
            const result = await this.verificationService.getVerificationStatus(sellerResourceOwnerId(req));
            return res.status(200).json(result);
        } catch (err) {
            console.error('[VerificationController] getVerificationStatus error:', this.formatError(err));
            return res.status(500).json({ message: 'Failed to get verification status' });
        }
    };

    getVerificationById = async (req, res) => {
        try {
            const result = await this.verificationService.getVerificationById({
                verificationId: req.params.id,
                sellerId: sellerResourceOwnerId(req),
                isAdmin: false,
            });
            return res.status(200).json({ verification: result });
        } catch (err) {
            if (err instanceof VerificationServiceError) {
                return res.status(err.status).json({ message: err.message });
            }
            console.error('[VerificationController] getVerificationById error:', this.formatError(err));
            return res.status(500).json({ message: 'Failed to get verification' });
        }
    };

    resubmitVerification = async (req, res) => {
        try {
            const result = await this.verificationService.resubmitVerification({
                sellerId: sellerResourceOwnerId(req),
                verificationId: req.params.id,
                data: req.body,
            });
            return res.status(200).json({ success: true, verification: result });
        } catch (err) {
            if (err instanceof VerificationServiceError) {
                return res.status(err.status).json({ success: false, message: err.message });
            }
            console.error('[VerificationController] resubmitVerification error:', this.formatError(err));
            return res.status(500).json({ success: false, message: 'Failed to resubmit verification' });
        }
    };

    listAdminVerifications = async (req, res) => {
        try {
            const status = req.query.status || null;
            const result = await this.verificationService.listAdminVerifications(status);
            return res.status(200).json({ verifications: result });
        } catch (err) {
            console.error('[VerificationController] listAdminVerifications error:', this.formatError(err));
            return res.status(500).json({ message: 'Failed to list verifications' });
        }
    };

    getAdminVerificationById = async (req, res) => {
        try {
            const result = await this.verificationService.getAdminVerificationById(
                req.params.id
            );
            return res.status(200).json(result);
        } catch (err) {
            if (err instanceof VerificationServiceError) {
                return res.status(err.status).json({ message: err.message });
            }
            console.error('[VerificationController] getAdminVerificationById error:', this.formatError(err));
            return res.status(500).json({ message: 'Failed to get verification' });
        }
    };

    getAdminVerificationDocument = async (req, res) => {
        try {
            const document = await this.verificationService.getAdminVerificationDocument({
                verificationId: req.params.id,
                documentId: req.params.documentId,
            });
            res.setHeader('Cache-Control', 'private, no-store');
            res.setHeader('Content-Type', document.ContentType ?? document.contentType ?? 'application/octet-stream');
            return res.send(document.Body ?? document.body);
        } catch (err) {
            if (err instanceof VerificationServiceError) return res.status(err.status).json({ message: err.message });
            console.error('[VerificationController] getAdminVerificationDocument error:', this.formatError(err));
            return res.status(500).json({ message: 'Failed to retrieve verification document' });
        }
    };

    reviewVerification = async (req, res) => {
        try {
            const { status, rejectionReason } = req.body;
            if (!['VERIFIED', 'REJECTED', 'PENDING', 'UNDER_REVIEW', 'NEEDS_RESUBMISSION'].includes(status)) {
                return res.status(400).json({
                    success: false, message: 'Invalid status' });
            }
            if (['REJECTED', 'NEEDS_RESUBMISSION'].includes(status) && !String(rejectionReason ?? '').trim()) {
                return res.status(400).json({
                    success: false, message: 'A rejection or resubmission reason is required' });
            }
            const result = await this.verificationService.reviewVerification({
                verificationId: req.params.id,
                adminId: req.user.id,
                status,
                rejectionReason,
            });
            return res.status(200).json({ success: true, verification: result });
        } catch (err) {
            if (err instanceof VerificationServiceError) {
                return res.status(err.status).json({ success: false, message: err.message });
            }
            console.error('[VerificationController] reviewVerification error:', this.formatError(err));
            return res.status(500).json({ success: false, message: 'Failed to review verification' });
        }
    };

    suspendVerification = async (req, res) => {
        try {
            const { note: suspensionReason } = req.body;
            const result = await this.verificationService.suspendVerification({
                verificationId: req.params.id,
                adminId: req.user.id,
                suspensionReason,
            });
            return res.status(200).json({ success: true, verification: result });
        } catch (err) {
            if (err instanceof VerificationServiceError) {
                return res.status(err.status).json({ success: false, message: err.message });
            }
            console.error('[VerificationController] suspendVerification error:', this.formatError(err));
            return res.status(500).json({ success: false, message: 'Failed to suspend verification' });
        }
    };

    reinstateVerification = async (req, res) => {
        try {
            const { status: targetStatus, reinstatementReason } = req.body;
            if (!['VERIFIED', 'PENDING'].includes(targetStatus)) {
                return res.status(400).json({
                    success: false, message: 'Invalid target status' });
            }
            const result = await this.verificationService.reinstateVerification({
                verificationId: req.params.id,
                adminId: req.user.id,
                targetStatus,
                reinstatementReason,
            });
            return res.status(200).json({ success: true, verification: result });
        } catch (err) {
            if (err instanceof VerificationServiceError) {
                return res.status(err.status).json({ success: false, message: err.message });
            }
            console.error('[VerificationController] reinstateVerification error:', this.formatError(err));
            return res.status(500).json({ success: false, message: 'Failed to reinstate verification' });
        }
    };

    getOwnTrustScore = async (req, res) => {
        try {
            const result = await this.verificationService.getOwnTrustScore(sellerResourceOwnerId(req));
            return res.status(200).json(result);
        } catch (err) {
            console.error('[VerificationController] getOwnTrustScore error:', this.formatError(err));
            return res.status(500).json({ message: 'Failed to get trust score' });
        }
    };

    getPublicTrustScore = async (req, res) => {
        try {
            const result = await this.verificationService.getPublicTrustScore(req.params.sellerId);
            return res.status(200).json(result);
        } catch (err) {
            console.error('[VerificationController] getPublicTrustScore error:', this.formatError(err));
            return res.status(500).json({ message: 'Failed to get trust score' });
        }
    };

    recalculateTrustScore = async (req, res) => {
        try {
            const result = await this.verificationService.calculateTrustScore(req.params.sellerId);
            return res.status(200).json({ success: true, result });
        } catch (err) {
            console.error('[VerificationController] recalculateTrustScore error:', this.formatError(err));
            return res.status(500).json({ message: 'Failed to recalculate trust score' });
        }
    };
}

module.exports = { VerificationController };
