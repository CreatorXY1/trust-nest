'use strict';

function registerSystemRoutes(app, deps) {
    const {
        dbOk,
        formatError,
        getBaseExchangeRates,
        getChatbotAutoReply,
        isGoogleOAuthConfigured,
        toBoolean,
    } = deps;

    app.post(['/api/chatbot', '/chatbot'], (req, res) => {
        const userMessage = String(req.body?.message || '').trim();
        if (!userMessage) return res.status(400).json({ reply: 'Message cannot be empty.' });
        return res.json({ reply: getChatbotAutoReply(userMessage) });
    });

    app.get('/api/health', async (req, res) => {
        const googleOAuthConfigured = isGoogleOAuthConfigured();
        res.json({
            status: 'ok',
            db: await dbOk(),
            timestamp: new Date().toISOString(),
            googleOAuth: {
                configured: googleOAuthConfigured,
                status: googleOAuthConfigured ? 'ready' : 'not_configured',
            },
        });
    });

    app.get('/api/currency/rates', async (req, res) => {
        try {
            const refresh = toBoolean(req.query?.refresh, false);
            const result = await getBaseExchangeRates({ force: refresh });
            return res.json({
                base: result.base,
                rates: result.rates,
                updated_at: result.fetchedAt ? new Date(result.fetchedAt).toISOString() : null,
                stale: Boolean(result.stale),
                source: result.source,
            });
        } catch (err) {
            console.error('[CurrencyRatesRoute]', formatError(err));
            return res.status(500).json({ message: 'Failed to load currency rates' });
        }
    });
}

module.exports = { registerSystemRoutes };
