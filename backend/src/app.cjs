'use strict';

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');

function buildAllowedOrigins({ clientOrigin, serverUrl }) {
    return [
        clientOrigin,
        // Auto-include Render's external URL so same-service deployments work without
        // needing CLIENT_ORIGIN to be manually configured in the dashboard.
        process.env.RENDER_EXTERNAL_URL,
        serverUrl,
        // Add Google OAuth domains for enhanced security.
        'https://accounts.google.com',
        'https://oauth2.googleapis.com',
    ].filter(Boolean);
}

function createCorsOptions(allowedOrigins) {
    return {
        origin: function (origin, callback) {
            // Allow requests with no origin (like mobile apps or curl requests).
            if (!origin) return callback(null, true);

            if (allowedOrigins.includes(origin)) {
                return callback(null, true);
            }

            if (process.env.NODE_ENV !== 'production') {
                const localhostPattern = /^https?:\/\/localhost:\d+$/;
                if (localhostPattern.test(origin)) {
                    return callback(null, true);
                }
            }

            console.warn('[CORS] Blocked request from unauthorized origin:', origin);
            callback(new Error('Not allowed by CORS'));
        },
        credentials: true,
        methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
        allowedHeaders: [
            'Origin',
            'X-Requested-With',
            'Content-Type',
            'Accept',
            'Authorization',
            'Cache-Control',
        ],
        exposedHeaders: ['Content-Length', 'X-Foo', 'X-Bar'],
        maxAge: 86400,
        preflightContinue: false,
        optionsSuccessStatus: 200,
    };
}

function createApplication({ clientOrigin, serverUrl }) {
    const allowedOrigins = buildAllowedOrigins({ clientOrigin, serverUrl });
    const corsOptions = createCorsOptions(allowedOrigins);
    const app = express();
    const server = http.createServer(app);
    const io = new Server(server, {
        cors: {
            origin: allowedOrigins,
            credentials: true,
            methods: ['GET', 'POST'],
        },
    });

    app.use(cors(corsOptions));
    app.use(express.json());
    app.use(express.urlencoded({ extended: true }));

    return { app, server, io, allowedOrigins, corsOptions };
}

module.exports = {
    buildAllowedOrigins,
    createCorsOptions,
    createApplication,
};
