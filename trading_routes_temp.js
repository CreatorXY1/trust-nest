// ── Trading Market Routes ────────────────────────────────────

// ── 3.1 GET /api/trading/posts — browse with filters and search ──
app.get('/api/trading/posts', async (req, res) => {
    const { category, min_price, max_price, location, fulfillment_method, q } = req.query;
    const page = Math.max(1, parseInt(req.query.page ?? '1', 10));
    const limit = 20;
    const offset = (page - 1) * limit;

    const conditions = ["tp.status = 'active'"];
    const params = [];
    let idx = 1;

    if (category) { conditions.push('tp.category = $' + idx++); params.push(category); }
    if (min_price !== undefined && min_price !== '') { conditions.push('tp.price >= $' + idx++); params.push(parseFloat(min_price)); }
    if (max_price !== undefined && max_price !== '') { conditions.push('tp.price <= $' + idx++); params.push(parseFloat(max_price)); }
    if (location) { conditions.push('tp.location ILIKE $' + idx++); params.push('%' + location + '%'); }
    if (fulfillment_method) { conditions.push('tp.fulfillment_method = $' + idx++); params.push(fulfillment_method); }
    if (q) {
        const p = '$' + idx++;
        conditions.push('(tp.title ILIKE ' + p + ' OR tp.description ILIKE ' + p + ' OR tp.brand ILIKE ' + p + ')');
        params.push('%' + q + '%');
    }

    const where = conditions.join(' AND ');
    const limitIdx = idx++;
    const offsetIdx = idx++;
    params.push(limit, offset);

    try {
        const result = await db.query(
            'SELECT tp.id, tp.title, tp.price, tp.currency, tp.condition, tp.category,' +
            ' tp.location, tp.fulfillment_method, tp.payment_method, tp.is_trade_open,' +
            ' tp.images[1] AS primary_image, tp.seller_id, tp.status, tp.created_at,' +
            ' u.name AS seller_name, u.avatar_url AS seller_avatar_url' +
            ' FROM trading_posts tp JOIN users u ON u.id = tp.seller_id' +
            ' WHERE ' + where +
            ' ORDER BY tp.created_at DESC' +
            ' LIMIT $' + limitIdx + ' OFFSET $' + offsetIdx,
            params
        );
        res.json({ posts: result.rows, page, limit });
    } catch (err) {
        console.error('[GET /api/trading/posts]', formatError(err));
        res.status(500).json({ message: 'Failed to fetch trading posts' });
    }
});

// ── 3.2 POST /api/trading/posts — create post ────────────
app.post('/api/trading/posts', auth, async (req, res) => {
    const {
        title, description, brand, condition, price, currency,
        location, fulfillment_method, payment_method, category,
        is_trade_open, images, video_url,
    } = req.body;

    try {
        const hasPhoto = await validateTraderProfilePhoto(req.user.id);
        if (!hasPhoto) {
            return res.status(400).json({ message: 'You must upload a real-face profile photo before posting a listing.' });
        }
    } catch (err) {
        console.error('[POST /api/trading/posts] profile check', formatError(err));
        return res.status(500).json({ message: 'Failed to validate profile photo' });
    }

    if (!validateTradingCategory(category)) {
        return res.status(400).json({
            message: "Category '" + category + "' is not permitted. Allowed categories: " + TRADING_PERMITTED_CATEGORIES.join(', '),
        });
    }

    const requiredFields = ['title', 'description', 'condition', 'price', 'location', 'fulfillment_method', 'payment_method', 'category'];
    const missing = requiredFields.filter((f) => {
        const val = req.body[f];
        return val === undefined || val === null || String(val).trim() === '';
    });
    if (!images || !Array.isArray(images) || images.length === 0) missing.push('images');
    if (missing.length > 0) {
        return res.status(400).json({ message: 'Missing required fields', fields: missing });
    }

    if (images.length < 1 || images.length > 10) {
        return res.status(400).json({ message: 'You must upload between 1 and 10 photos.' });
    }

    if (video_url && Array.isArray(video_url) && video_url.length > 1) {
        return res.status(400).json({ message: 'You may upload at most 1 video.' });
    }

    try {
        const result = await db.query(
            'INSERT INTO trading_posts' +
            ' (id, seller_id, title, description, brand, category, condition, price, currency,' +
            '  fulfillment_method, payment_method, location, is_trade_open, images, video_url)' +
            ' VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)' +
            ' RETURNING *',
            [
                uuid(), req.user.id, title.trim(), description.trim(),
                brand ? brand.trim() : null, category, condition,
                parseFloat(price), currency || 'PHP',
                fulfillment_method, payment_method, location.trim(),
                Boolean(is_trade_open), images,
                video_url || null,
            ]
        );
        res.status(201).json({ post: result.rows[0] });
    } catch (err) {
        console.error('[POST /api/trading/posts]', formatError(err));
        res.status(500).json({ message: 'Failed to create trading post' });
    }
});

// ── 3.3 GET /api/trading/posts/:id — post detail with comments ──
app.get('/api/trading/posts/:id', async (req, res) => {
    try {
        const postResult = await db.query(
            'SELECT tp.*, tp.images[1] AS primary_image,' +
            ' u.name AS seller_name, u.avatar_url AS seller_avatar_url' +
            ' FROM trading_posts tp JOIN users u ON u.id = tp.seller_id' +
            " WHERE tp.id = $1 AND tp.status != 'deleted'",
            [req.params.id]
        );
        if (!postResult.rows.length) {
            return res.status(404).json({ message: 'Trading post not found.' });
        }
        const post = postResult.rows[0];

        const commentsResult = await db.query(
            'SELECT c.id, c.content, c.created_at, c.parent_comment_id,' +
            ' u.name AS author_name, u.avatar_url AS author_avatar_url' +
            ' FROM trading_post_comments c JOIN users u ON u.id = c.author_id' +
            ' WHERE c.post_id = $1 ORDER BY c.created_at ASC',
            [req.params.id]
        );

        const topLevel = [];
        const byId = {};
        for (const row of commentsResult.rows) { byId[row.id] = { ...row, replies: [] }; }
        for (const row of commentsResult.rows) {
            if (row.parent_comment_id) {
                if (byId[row.parent_comment_id]) byId[row.parent_comment_id].replies.push(byId[row.id]);
            } else {
                topLevel.push(byId[row.id]);
            }
        }

        res.json({ post: { ...post, comments: topLevel } });
    } catch (err) {
        console.error('[GET /api/trading/posts/:id]', formatError(err));
        res.status(500).json({ message: 'Failed to fetch trading post' });
    }
});

// ── 3.4 PUT /api/trading/posts/:id — edit post ───────────
app.put('/api/trading/posts/:id', auth, async (req, res) => {
    try {
        const postResult = await db.query(
            "SELECT * FROM trading_posts WHERE id = $1 AND status != 'deleted'",
            [req.params.id]
        );
        if (!postResult.rows.length) {
            return res.status(404).json({ message: 'Trading post not found.' });
        }
        const post = postResult.rows[0];
        if (post.seller_id !== req.user.id) {
            return res.status(403).json({ message: 'You do not have permission to edit this post.' });
        }

        const txResult = await db.query(
            "SELECT id FROM trading_transactions WHERE post_id = $1 AND status IN ('contract_agreed', 'payment_held', 'completed') LIMIT 1",
            [req.params.id]
        );
        const hasActiveTx = txResult.rows.length > 0;

        const { title, description, condition, price, location, fulfillment_method, payment_method, brand, category, is_trade_open, images, video_url } = req.body;

        if (hasActiveTx) {
            const lockedFields = ['title', 'description', 'condition', 'price'];
            if (lockedFields.some((f) => req.body[f] !== undefined)) {
                return res.status(400).json({
                    message: 'This post is locked during an active transaction. Price and item details cannot be edited.',
                });
            }
        }

        const result = await db.query(
            'UPDATE trading_posts SET' +
            ' title = COALESCE($2, title),' +
            ' description = COALESCE($3, description),' +
            ' condition = COALESCE($4, condition),' +
            ' price = COALESCE($5, price),' +
            ' location = COALESCE($6, location),' +
            ' fulfillment_method = COALESCE($7, fulfillment_method),' +
            ' payment_method = COALESCE($8, payment_method),' +
            ' brand = COALESCE($9, brand),' +
            ' category = COALESCE($10, category),' +
            ' is_trade_open = COALESCE($11, is_trade_open),' +
            ' images = COALESCE($12, images),' +
            ' video_url = COALESCE($13, video_url),' +
            ' updated_at = NOW()' +
            ' WHERE id = $1 RETURNING *',
            [
                req.params.id,
                title !== undefined ? title : null,
                description !== undefined ? description : null,
                condition !== undefined ? condition : null,
                price !== undefined ? parseFloat(price) : null,
                location !== undefined ? location : null,
                fulfillment_method !== undefined ? fulfillment_method : null,
                payment_method !== undefined ? payment_method : null,
                brand !== undefined ? brand : null,
                category !== undefined ? category : null,
                is_trade_open !== undefined ? Boolean(is_trade_open) : null,
                images !== undefined ? images : null,
                video_url !== undefined ? video_url : null,
            ]
        );
        res.json({ post: result.rows[0] });
    } catch (err) {
        console.error('[PUT /api/trading/posts/:id]', formatError(err));
        res.status(500).json({ message: 'Failed to update trading post' });
    }
});

// ── 3.5 DELETE /api/trading/posts/:id — soft delete ──────
app.delete('/api/trading/posts/:id', auth, async (req, res) => {
    try {
        const postResult = await db.query(
            "SELECT seller_id FROM trading_posts WHERE id = $1 AND status != 'deleted'",
            [req.params.id]
        );
        if (!postResult.rows.length) {
            return res.status(404).json({ message: 'Trading post not found.' });
        }
        if (postResult.rows[0].seller_id !== req.user.id) {
            return res.status(403).json({ message: 'You do not have permission to delete this post.' });
        }
        await db.query(
            "UPDATE trading_posts SET status = 'deleted', updated_at = NOW() WHERE id = $1",
            [req.params.id]
        );
        res.json({ success: true });
    } catch (err) {
        console.error('[DELETE /api/trading/posts/:id]', formatError(err));
        res.status(500).json({ message: 'Failed to delete trading post' });
    }
});

// ── 3.6 PATCH /api/trading/posts/:id/status — mark as sold ──
app.patch('/api/trading/posts/:id/status', auth, async (req, res) => {
    try {
        const postResult = await db.query(
            "SELECT seller_id FROM trading_posts WHERE id = $1 AND status != 'deleted'",
            [req.params.id]
        );
        if (!postResult.rows.length) {
            return res.status(404).json({ message: 'Trading post not found.' });
        }
        if (postResult.rows[0].seller_id !== req.user.id) {
            return res.status(403).json({ message: 'You do not have permission to update this post.' });
        }
        const result = await db.query(
            "UPDATE trading_posts SET status = 'sold', updated_at = NOW() WHERE id = $1 RETURNING *",
            [req.params.id]
        );
        res.json({ post: result.rows[0] });
    } catch (err) {
        console.error('[PATCH /api/trading/posts/:id/status]', formatError(err));
        res.status(500).json({ message: 'Failed to update post status' });
    }
});

// ── 3.7 GET /api/trading/my-posts — own posts all statuses ──
app.get('/api/trading/my-posts', auth, async (req, res) => {
    try {
        const result = await db.query(
            'SELECT tp.id, tp.title, tp.price, tp.currency, tp.condition, tp.category,' +
            ' tp.location, tp.fulfillment_method, tp.payment_method, tp.is_trade_open,' +
            ' tp.images[1] AS primary_image, tp.seller_id, tp.status, tp.created_at, tp.updated_at,' +
            ' u.name AS seller_name, u.avatar_url AS seller_avatar_url' +
            ' FROM trading_posts tp JOIN users u ON u.id = tp.seller_id' +
            ' WHERE tp.seller_id = $1 ORDER BY tp.created_at DESC',
            [req.user.id]
        );
        res.json({ posts: result.rows });
    } catch (err) {
        console.error('[GET /api/trading/my-posts]', formatError(err));
        res.status(500).json({ message: 'Failed to fetch your trading posts' });
    }
});

