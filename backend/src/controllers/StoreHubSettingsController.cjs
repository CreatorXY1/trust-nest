'use strict';

const { StoreHubSettingsError } = require('../services/StoreHubSettingsService.cjs');

class StoreHubSettingsController {
    constructor({ service, formatError = (error) => error?.message }) {
        this.service = service;
        this.formatError = formatError;
    }

    get = async (req, res) => this.run(req, res, () => this.service.get({
        businessId: req.storeHubContext.businessId,
        actorId: req.user.id,
    }));

    update = async (req, res) => this.run(req, res, () => this.service.update({
        businessId: req.storeHubContext.businessId,
        actorId: req.user.id,
        body: req.body ?? {},
        requestId: req.id,
    }));

    uploadProfileImage = async (req, res) => this.run(req, res, () => this.service.uploadProfileImage({
        businessId: req.storeHubContext.businessId,
        actorId: req.user.id,
        file: req.file,
        requestId: req.id,
    }));

    removeProfileImage = async (req, res) => this.run(req, res, () => this.service.removeProfileImage({
        businessId: req.storeHubContext.businessId,
        actorId: req.user.id,
        requestId: req.id,
    }));

    async run(req, res, operation) {
        try { return res.json(await operation()); }
        catch (error) {
            if (error instanceof StoreHubSettingsError || error?.status) {
                return res.status(error.status ?? 500).json({ message: error.message });
            }
            console.error('[StoreHubSettings]', this.formatError(error));
            return res.status(500).json({ message: 'Business settings could not be saved.' });
        }
    }
}

module.exports = { StoreHubSettingsController };
