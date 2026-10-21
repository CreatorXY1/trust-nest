'use strict';

class HomepageController {
    constructor({ homepageService }) {
        this.homepageService = homepageService;
    }

    getContent = async (_req, res) => {
        try {
            return res.json(await this.homepageService.getContent());
        } catch (error) {
            console.error('[HomepageContent]', error.message);
            return res.status(500).json({ message: 'Failed to fetch homepage content' });
        }
    };
}

module.exports = { HomepageController };
