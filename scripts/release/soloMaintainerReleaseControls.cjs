'use strict';

const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const SOLO_RELEASE_ID = 'trustnest-admin-team-payout-candidate-20261014';
const MAX_RELEASE_WINDOW_MS = 4 * 60 * 60 * 1000;
const MAX_T0_AGE_MS = 15 * 60 * 1000;
const BASE_MANIFEST_PATH = path.resolve(__dirname, 'release-manifest.cjs');
const CANDIDATE_MANIFEST_PATH = path.resolve(__dirname, 'release-manifest-v4-admin-candidate.cjs');
const v3 = require('./release-manifest-v3-candidate.cjs');
const READINESS_RELEASE_ID = 'trustnest-seller-delivery-readiness-candidate-20261014';
const READINESS_MANIFEST_PATH = path.resolve(__dirname, 'release-manifest-v3-readiness-candidate.cjs');
const READINESS_MANIFEST_SHA256 = '8d6cc98a336eaaab3085b574538f8e6ef499eecafc6c93ee62d61a244536c3d5';
const READINESS_SOURCE_COMMIT_SHA = '171b4d23c13965929c7eef6fbee202eba59dddd8';
const READINESS_TARGET = { host: 'ep-cold-mud-ani215qb.c-6.us-east-1.aws.neon.tech', database: 'neondb' };
const CATALOG_RELEASE_ID = 'trustnest-store-hub-catalog-authoritative-candidate-20261014';
const CATALOG_MANIFEST_PATH = path.resolve(__dirname, 'release-manifest-v5-catalog-authoritative-candidate.cjs');
const CATALOG_MANIFEST_SHA256 = '14cfbfd8f7fb4ff5e3cde315d1446cc0e72549c592fd389d4e0bfa4753b2a6f3';
const CATALOG_SOURCE_COMMIT_SHA = '4339734ae307bf3de27bd5f84d4561709d03e3fb';
const ESCROW_FEE_RELEASE_ID = 'trustnest-store-hub-global-escrow-fee-candidate-20261015';
const ESCROW_FEE_MANIFEST_PATH = path.resolve(__dirname, 'release-manifest-v6-global-escrow-fee-candidate.cjs');
const ESCROW_FEE_MANIFEST_SHA256 = '579256c36f466ac8c399c22927a26a1f6b127a4d70778efe17771a7f0b40fd32';
const ESCROW_FEE_SOURCE_COMMIT_SHA = 'cdf19e82f027820a1428a59b0cba440e4e75bdc4';
const AUDIT_ACTOR_RELEASE_ID = 'trustnest-store-hub-audit-actor-fk-candidate-20261016';
const AUDIT_ACTOR_MANIFEST_PATH = path.resolve(__dirname, 'release-manifest-v7-store-hub-audit-actor-fk-candidate.cjs');
const AUDIT_ACTOR_MANIFEST_SHA256 = '29ccb6424673d931723850a6a89563503bc965d7269d2037e79bd79ea2af3148';
const SELLER_CATALOG_REPAIR_RELEASE_ID = 'trustnest-store-hub-seller-catalog-repair-candidate-20261020';
const SELLER_CATALOG_REPAIR_MANIFEST_PATH = path.resolve(__dirname, 'release-manifest-v11-seller-catalog-repair-candidate.cjs');
const SELLER_CATALOG_REPAIR_MANIFEST_SHA256 = '2ee011ddfe9c487396775fa3f04c9fd8665a0b01928fdcda27ada43535d7ca22';
const SELLER_CATALOG_REPAIR_BASE_MANIFEST_PATH = path.resolve(__dirname, 'release-manifest-v7-store-hub-audit-actor-fk-candidate.cjs');
const SELLER_CATALOG_REPAIR_BASE_MANIFEST_SHA256 = '29ccb6424673d931723850a6a89563503bc965d7269d2037e79bd79ea2af3148';
const SELLER_CATALOG_FORWARD_RELEASE_ID = 'trustnest-store-hub-seller-catalog-forward-repair-candidate-20261020';
const SELLER_CATALOG_FORWARD_MANIFEST_PATH = path.resolve(__dirname, 'release-manifest-v12-seller-catalog-forward-repair-candidate.cjs');
const SELLER_CATALOG_FORWARD_BASE_MANIFEST_PATH = SELLER_CATALOG_REPAIR_BASE_MANIFEST_PATH;
const SELLER_CATALOG_FORWARD_BASE_MANIFEST_SHA256 = SELLER_CATALOG_REPAIR_BASE_MANIFEST_SHA256;
const SELLER_CATALOG_FORWARD_MANIFEST_SHA256 = '68194f9a8001239030f2a713252f2d40493449d01cc69abe9e71345251f8a9d9';
const INVITATION_REDEEMER_RELEASE_ID = 'trustnest-store-hub-invitation-redeemer-forward-repair-candidate-20261020';
const INVITATION_REDEEMER_MANIFEST_PATH = path.resolve(__dirname, 'release-manifest-v13-store-hub-invitation-redeemer-repair-candidate.cjs');
const INVITATION_REDEEMER_MANIFEST_SHA256 = '2a597a4579c9975b818eac80ffb5db41b79d9b163128cf06f65d977ba279306e';
const INVITATION_REDEEMER_BASE_MANIFEST_PATH = SELLER_CATALOG_FORWARD_MANIFEST_PATH;
const INVITATION_REDEEMER_BASE_MANIFEST_SHA256 = SELLER_CATALOG_FORWARD_MANIFEST_SHA256;
const PAYOUT_METHOD_RELEASE_ID = 'trustnest-store-hub-payout-method-contract-repair-candidate-20261020';
const PAYOUT_METHOD_MANIFEST_PATH = path.resolve(__dirname, 'release-manifest-v14-store-hub-payout-method-repair-candidate.cjs');
const PAYOUT_METHOD_MANIFEST_SHA256 = '56115720e44de839d488a777e2ffe50bb815b4b26950a641ac564bbc6589ff9b';
const PAYOUT_METHOD_SOURCE_COMMIT_SHA = 'fcec28b5d2385b96a5da421e5239edd8f2e0530e';
const PAYOUT_METHOD_TARGET = { host: 'ep-cold-mud-ani215qb.c-6.us-east-1.aws.neon.tech', database: 'neondb' };
const MANAGER_PAYOUT_RELEASE_ID = 'trustnest-store-hub-manager-payout-candidate-20261022';
const MANAGER_PAYOUT_MANIFEST_PATH = path.resolve(__dirname, 'release-manifest-v15-store-hub-manager-payout-candidate.cjs');
const MANAGER_PAYOUT_MANIFEST_SHA256 = 'd00fcfa3206f3b82f0688879b16ec5a63cd05700bf89a7d9c2c01d66a59f71ea';
const MANAGER_PAYOUT_TARGET = { host: 'ep-cold-mud-ani215qb.c-6.us-east-1.aws.neon.tech', database: 'neondb' };
const NOTIFICATION_TYPE_RELEASE_ID = 'trustnest-notifications-type-check-candidate-20261025';
const NOTIFICATION_TYPE_MANIFEST_PATH = path.resolve(__dirname, 'release-manifest-v16-notifications-type-check-candidate.cjs');
const NOTIFICATION_TYPE_MANIFEST_SHA256 = '039b84f81b5e07d8ac2367c572db301e2d5bfadaf0a39cde5b70bdf524a040a5';
const NOTIFICATION_TYPE_TARGET = { host: 'ep-cold-mud-ani215qb.c-6.us-east-1.aws.neon.tech', database: 'neondb' };
const NOTIFICATION_TYPE_REPAIR_RELEASE_ID = 'trustnest-notifications-type-check-repair-candidate-20261026';
const NOTIFICATION_TYPE_REPAIR_MANIFEST_PATH = path.resolve(__dirname, 'release-manifest-v17-notifications-type-check-repair-candidate.cjs');
const NOTIFICATION_TYPE_REPAIR_MANIFEST_SHA256 = '56f262029c2b990a8287169994d858d2ab3533c31885e86bed4928d50f28a183';
const NOTIFICATION_TYPE_REPAIR_TARGET = NOTIFICATION_TYPE_TARGET;
const NOTIFICATION_TYPE_REPAIR_MIGRATION_PATH = path.resolve(__dirname, '../migrations/20261026_repair_notifications_type_check.sql');
const TIMER_RELEASE_ID = 'trustnest-escrow-review-timer-candidate-20261018';
const TIMER_MANIFEST_PATH = path.resolve(__dirname, 'release-manifest-v10-escrow-review-timer-candidate.cjs');
const TIMER_MANIFEST_SHA256 = '73ee6af11ca2dfdafbb5a7578d8a37979c6508b218a16f09fdc705f97b558976';
const TIMER_CANDIDATE_POLICY_PATH = path.resolve(__dirname, 'escrowTimerCandidatePolicy.cjs');
const TIMER_SOLO_RELEASE_CONTROLS_PATH = path.resolve(__filename);
const TIMER_TARGET = { host: 'ep-cold-mud-ani215qb.c-6.us-east-1.aws.neon.tech', database: 'neondb' };
const { TIMER_CANDIDATE_EXTRA_CHECKS } = require(TIMER_CANDIDATE_POLICY_PATH);
const NOTIFICATION_TYPE_CANDIDATE_POLICY_PATH = path.resolve(__dirname, 'notificationTypeCandidatePolicy.cjs');
const { NOTIFICATION_TYPE_CANDIDATE_EXTRA_CHECKS } = require(NOTIFICATION_TYPE_CANDIDATE_POLICY_PATH);
const SOLO_ARTIFACTS = [
    ...v3.ARTIFACTS.slice(13).map(({ order, version, file, checksum, ledger, handledBy, allowReconcile }) => ({ order, version, file, checksum, ledger, handledBy, allowReconcile })),
    { order: 17, version: 2026101401, file: '20261011_admin_team_structure.sql', checksum: '1823bfecda08b0eb7075f377289cc29af40c293434ebda68119e746899411f23' },
    { order: 18, version: 2026101402, file: '20261014_admin_finance_payout_permission_backfill.sql', checksum: '24b18833b0f96103ad8ec6d87a33581be9894e9196b45308d23a39a2c23ad60b' },
];
const READINESS_SOLO_ARTIFACTS = [
    {
        order: 14,
        version: 2026101403,
        file: '20261014_store_hub_readiness_schema_reconciliation.sql',
        checksum: '69199c2711bc8b735823fa79b9f38d679b6322fb783f62e8b64246f71b85163f',
        ledger: 'release',
        handledBy: 'runner',
        allowReconcile: false,
    },
];
const CATALOG_SOLO_ARTIFACTS = [
    ...READINESS_SOLO_ARTIFACTS,
    {
        order: 15,
        version: 2026101404,
        file: '20261014_store_hub_catalog_authoritative_product_data.sql',
        checksum: 'd1dd11d9102379faad6b7e9dce65c06b496af9730f6c51c9661072c65b6468ba',
        ledger: 'release',
        handledBy: 'runner',
        allowReconcile: false,
    },
];
const ESCROW_FEE_SOLO_ARTIFACTS = [
    ...CATALOG_SOLO_ARTIFACTS,
    {
        order: 16,
        version: 2026101501,
        file: '20261015_platform_escrow_fee_policy.sql',
        checksum: '9eb5dfd98975da797bcb61d29267560f4cfce6eef6af5dc89251d85543e2514b',
        ledger: 'release',
        handledBy: 'runner',
        allowReconcile: false,
    },
];
const AUDIT_ACTOR_SOLO_ARTIFACTS = [
    ...ESCROW_FEE_SOLO_ARTIFACTS,
    {
        order: 17,
        version: 2026101601,
        file: '20261016_store_hub_audit_actor_user_fk.sql',
        checksum: '678bb798595de1ada20d6110cb6c1423cdd0a10c38244e728b1c6b2e166e11cc',
        ledger: 'release',
        handledBy: 'runner',
        allowReconcile: false,
    },
];
const SELLER_CATALOG_REPAIR_SOLO_ARTIFACTS = [
    ...AUDIT_ACTOR_SOLO_ARTIFACTS.slice(0, 3),
    {
        order: 17,
        version: 2026101601,
        file: '20261016_store_hub_audit_actor_user_fk.sql',
        checksum: 'f7f98dbaa19408670249955e66ee43c26ba90da9c126c63cdb86c17e67f5dd2e',
        ledger: 'release',
        handledBy: 'runner',
        allowReconcile: false,
    },
];
const SELLER_CATALOG_FORWARD_SOLO_ARTIFACTS = [
    ...AUDIT_ACTOR_SOLO_ARTIFACTS,
    {
        order: 18,
        version: 2026102001,
        file: '20261020_store_hub_audit_actor_fk_repair.sql',
        checksum: 'bf30fc3eb05dc6f499b16a9bc1b738a45c8dbbfbf5bf3bc85f140341ee131bfc',
        ledger: 'release',
        handledBy: 'runner',
        allowReconcile: false,
    },
];
const INVITATION_REDEEMER_SOLO_ARTIFACTS = [
    ...SELLER_CATALOG_FORWARD_SOLO_ARTIFACTS,
    {
        order: 19,
        version: 2026102002,
        file: '20261020_store_hub_invitation_redeemer_fk_repair.sql',
        checksum: '5ae7dc57e292e9531856cb22bdb946d7be0605bdf4c9e738eeeeec2976a08e55',
        ledger: 'release',
        handledBy: 'runner',
        allowReconcile: false,
    },
];
const PAYOUT_METHOD_SOLO_ARTIFACTS = [
    ...INVITATION_REDEEMER_SOLO_ARTIFACTS,
    {
        order: 20,
        version: 2026102003,
        file: '20261020_store_hub_payout_method_contract_repair.sql',
        checksum: '3d7f6b5b0fe07fbc38cc72eaf7fee040585691d40b190435244ee094a293943c',
        ledger: 'release',
        handledBy: 'runner',
        allowReconcile: false,
    },
];
const MANAGER_PAYOUT_SOLO_ARTIFACTS = [
    {
        order: 14,
        version: 2026102201,
        file: '20261022_store_hub_manager_payout_requests.sql',
        checksum: '01c39b23557b3c02cad5f1be7d62b299836cb9861f9d4471f055030f8cc3e26d',
        ledger: 'release',
        handledBy: 'runner',
        allowReconcile: false,
    },
];
const NOTIFICATION_TYPE_SOLO_ARTIFACTS = [
    {
        order: 14,
        version: 2026102501,
        file: '20261022_store_hub_z_seller_order_notifications.sql',
        checksum: 'a50f7c3b25b4008094bd85e3510d9f009769c0c3155d41363819cb4e208b2498',
        ledger: 'release',
        handledBy: 'runner',
        allowReconcile: false,
    },
];
const NOTIFICATION_TYPE_REPAIR_SOLO_ARTIFACTS = [
    {
        order: 14,
        version: 2026102601,
        file: '20261026_repair_notifications_type_check.sql',
        checksum: 'a50f7c3b25b4008094bd85e3510d9f009769c0c3155d41363819cb4e208b2498',
        ledger: 'release',
        handledBy: 'runner',
        allowReconcile: false,
    },
];
const TIMER_SOLO_ARTIFACTS = [
    {
        order: 14,
        version: 2026101803,
        file: '20261018_escrow_review_timer_pause_resume.sql',
        checksum: '8906f4474a74c8cc2e7b605596ea84af3da135bf708bc930183edfea59b7ffec',
        ledger: 'release',
        handledBy: 'runner',
        allowReconcile: false,
    },
];

const SOLO_PROFILES = [
    {
        releaseId: SOLO_RELEASE_ID,
        approvalMode: 'SOLO_MAINTAINER_BOUNDED_ADMIN_RECONCILIATION',
        manifestPath: CANDIDATE_MANIFEST_PATH,
        artifacts: SOLO_ARTIFACTS,
        sourcePaths: [CANDIDATE_MANIFEST_PATH, path.resolve(__dirname, 'release-manifest-v3-candidate.cjs')],
    },
    {
        releaseId: READINESS_RELEASE_ID,
        approvalMode: 'SOLO_MAINTAINER_BOUNDED_SELLER_DELIVERY_READINESS',
        manifestPath: READINESS_MANIFEST_PATH,
        manifestSha256: READINESS_MANIFEST_SHA256,
        candidateSourceCommitSha: READINESS_SOURCE_COMMIT_SHA,
        target: READINESS_TARGET,
        artifacts: READINESS_SOLO_ARTIFACTS,
        sourceFiles: {
            'backend/src/database/storeHubReadinessContracts.cjs': '81304d55aca36638d51c0e9c1e32e0d5bed830d44e1a22885d69164390f53b72',
            'backend/src/database/__tests__/storeHubReadiness.test.cjs': '221166475d11a93f5001e71ab69f709070d00691ef67222fa20f7a426c184d73',
            'scripts/migrations/20261014_store_hub_readiness_schema_reconciliation.sql': '69199c2711bc8b735823fa79b9f38d679b6322fb783f62e8b64246f71b85163f',
            'scripts/release/release-manifest-v3-readiness-candidate.cjs': READINESS_MANIFEST_SHA256,
        },
    },
    {
        releaseId: CATALOG_RELEASE_ID,
        approvalMode: 'SOLO_MAINTAINER_BOUNDED_CATALOG_RECONCILIATION',
        manifestPath: CATALOG_MANIFEST_PATH,
        manifestSha256: CATALOG_MANIFEST_SHA256,
        candidateSourceCommitSha: CATALOG_SOURCE_COMMIT_SHA,
        artifacts: CATALOG_SOLO_ARTIFACTS,
        sourceFiles: {
            'backend/src/database/storeHubReadinessContracts.cjs': '174e1cde4d3a080b438488e34fda5a207f446c60785c622594c0200bb1257254',
            'backend/src/repositories/SellerRepository.cjs': 'bc619b91feb37f8b153aee0872a39e83ddd7bf2587ccef189dd559fde30e1ec6',
            'backend/src/repositories/StoreHubCatalogRepository.cjs': '36bb48990e666305befeeab9e6b788c470e1ccb2b73a056964bd2db185055703',
            'backend/src/routes/storeHub.routes.cjs': '2a3aeecb1473c7829f3e9417f7588ff9f636211b6bfbe9b67d878040451ccc1e',
            'backend/src/services/SellerService.cjs': 'cdfffe2ebb00779c25bf2ce69f6a8004cf1c9395e9cf79de350344759e86263f',
            'backend/src/services/StoreHubCatalogService.cjs': '37c68a57e667eb58e94f7e6972c29572662bef626805bc3fa97653feb1eb471e',
            'schema.sql': '0d89333385565c163d64e6fa4d84c4d330fd186a3d3a76d07eec937ba8db00c2',
            'scripts/migrations/20261014_store_hub_readiness_schema_reconciliation.sql': '69199c2711bc8b735823fa79b9f38d679b6322fb783f62e8b64246f71b85163f',
            'scripts/migrations/20261014_store_hub_catalog_authoritative_product_data.sql': 'd1dd11d9102379faad6b7e9dce65c06b496af9730f6c51c9661072c65b6468ba',
            'server.cjs': '067d0ae44a496fa29bd58055b71916707ebd56dd9a767779b01ac42c63abc8ee',
            'src/pages/seller/SellerProductsPage.jsx': '5f8e42b243b2a517a55623afbfa15205d574cc3bbf0a8612a88b66fd40d634c0',
            'src/pages/storeHub/ManagerProductCatalogPanel.jsx': '1d42a526b86108e1603674975b6464a3b2ad21af92f9f7052c4b6995adfed410',
            'src/services/api.js': 'a8238df74e231379803efe0d54888e3c4818f3a4225c224295dc45f21316a551',
        },
    },
    {
        releaseId: ESCROW_FEE_RELEASE_ID,
        approvalMode: 'SOLO_MAINTAINER_BOUNDED_GLOBAL_ESCROW_FEE',
        manifestPath: ESCROW_FEE_MANIFEST_PATH,
        manifestSha256: ESCROW_FEE_MANIFEST_SHA256,
        candidateSourceCommitSha: ESCROW_FEE_SOURCE_COMMIT_SHA,
        artifacts: ESCROW_FEE_SOLO_ARTIFACTS,
        sourceFiles: {
            'backend/middleware/adminPolicy.cjs': '95b0fcc161a0dc942a4fceb61402c74114c4f9a34a37d9a99569db88e8c9dad6',
            'backend/src/controllers/PlatformEscrowFeePolicyController.cjs': '3cc96b43b14665c0c6591e3fc3001ea99f3a5ad8507d648e70f373c7cce44444',
            'backend/src/controllers/StoreHubCatalogController.cjs': 'adc48241fb9b8d03b64fb6c5901a247c5a6e01bb92f623e52c10929f58191a8c',
            'backend/src/database/storeHubReadinessContracts.cjs': '5ecc02c879c865561c1412f9c043983eda834c488af6cc9914c34ed949d3adb5',
            'backend/src/repositories/PlatformEscrowFeePolicyRepository.cjs': '35c9da990f8d9a518001cdf67e22867d0ca4c5145ff9e25e223831d5ed2ec3c7',
            'backend/src/repositories/StoreHubCatalogRepository.cjs': 'bac3cb8562439e2fe2dbd886dda30a813985fb37c90f15f3927f86a999ac58e3',
            'backend/src/routes/escrow.routes.cjs': '4b661aff366958e74d4d30c0dcc5407475c556a48608938cbd9c90128c57a95e',
            'backend/src/routes/storeHub.routes.cjs': '89538657d9fd58c9143fe0f23aa816cad60c4743b6c73946d081ca82fea086d3',
            'backend/src/services/StoreHubCatalogService.cjs': '50323e957ae86f4aabd01e4633a68f035fad4fadf65fe097dd97d33a11974c2f',
            'schema.sql': 'b17abbe77f095dafcffd27751b831d344a58ce0eb9a0b495ccb63c20b160b239',
            'scripts/migrations/20261015_platform_escrow_fee_policy.sql': '9eb5dfd98975da797bcb61d29267560f4cfce6eef6af5dc89251d85543e2514b',
            'src/pages/admin/AdminEscrowCenterPage.jsx': '820c8725639785399356984b91cd2bcc5e8b0b8f193a9e0bf9f6e553eeaef34e',
            'src/pages/storeHub/ManagerProductCatalogPanel.jsx': 'b3bc2980426d09f306a10d2478e65bd867dabb56d504d1e631ad78dc08b8e634',
            'src/services/api.js': '55d75672a303aa4715b12d5005963b08593ec37e7ec3fff9f4193722d1b4460b',
        },
    },
    {
        releaseId: AUDIT_ACTOR_RELEASE_ID,
        approvalMode: 'SOLO_MAINTAINER_BOUNDED_AUDIT_ACTOR_FK_REPAIR',
        manifestPath: AUDIT_ACTOR_MANIFEST_PATH,
        manifestSha256: AUDIT_ACTOR_MANIFEST_SHA256,
        target: { host: 'ep-cold-mud-ani215qb.c-6.us-east-1.aws.neon.tech', database: 'neondb' },
        artifacts: AUDIT_ACTOR_SOLO_ARTIFACTS,
    },
    {
        releaseId: SELLER_CATALOG_REPAIR_RELEASE_ID,
        approvalMode: 'SOLO_MAINTAINER_BOUNDED_SELLER_CATALOG_REPAIR',
        manifestPath: SELLER_CATALOG_REPAIR_MANIFEST_PATH,
        manifestSha256: SELLER_CATALOG_REPAIR_MANIFEST_SHA256,
        target: { host: 'ep-cold-mud-ani215qb.c-6.us-east-1.aws.neon.tech', database: 'neondb' },
        artifacts: SELLER_CATALOG_REPAIR_SOLO_ARTIFACTS,
        sourcePaths: [SELLER_CATALOG_REPAIR_MANIFEST_PATH, SELLER_CATALOG_REPAIR_BASE_MANIFEST_PATH],
        sourceFileHashes: { [SELLER_CATALOG_REPAIR_BASE_MANIFEST_PATH]: SELLER_CATALOG_REPAIR_BASE_MANIFEST_SHA256 },
    },
    {
        releaseId: SELLER_CATALOG_FORWARD_RELEASE_ID,
        approvalMode: 'SOLO_MAINTAINER_BOUNDED_SELLER_CATALOG_FORWARD_REPAIR',
        manifestPath: SELLER_CATALOG_FORWARD_MANIFEST_PATH,
        manifestSha256: SELLER_CATALOG_FORWARD_MANIFEST_SHA256,
        target: { host: 'ep-cold-mud-ani215qb.c-6.us-east-1.aws.neon.tech', database: 'neondb' },
        artifacts: SELLER_CATALOG_FORWARD_SOLO_ARTIFACTS,
        sourcePaths: [SELLER_CATALOG_FORWARD_MANIFEST_PATH, SELLER_CATALOG_FORWARD_BASE_MANIFEST_PATH],
        sourceFileHashes: { [SELLER_CATALOG_FORWARD_BASE_MANIFEST_PATH]: SELLER_CATALOG_FORWARD_BASE_MANIFEST_SHA256 },
    },
    {
        releaseId: INVITATION_REDEEMER_RELEASE_ID,
        approvalMode: 'SOLO_MAINTAINER_BOUNDED_INVITATION_REDEEMER_FORWARD_REPAIR',
        manifestPath: INVITATION_REDEEMER_MANIFEST_PATH,
        manifestSha256: INVITATION_REDEEMER_MANIFEST_SHA256,
        target: { host: 'ep-cold-mud-ani215qb.c-6.us-east-1.aws.neon.tech', database: 'neondb' },
        artifacts: INVITATION_REDEEMER_SOLO_ARTIFACTS,
        sourcePaths: [
            INVITATION_REDEEMER_MANIFEST_PATH,
            INVITATION_REDEEMER_BASE_MANIFEST_PATH,
            SELLER_CATALOG_FORWARD_BASE_MANIFEST_PATH,
        ],
        sourceFileHashes: {
            [INVITATION_REDEEMER_BASE_MANIFEST_PATH]: INVITATION_REDEEMER_BASE_MANIFEST_SHA256,
            [SELLER_CATALOG_FORWARD_BASE_MANIFEST_PATH]: SELLER_CATALOG_FORWARD_BASE_MANIFEST_SHA256,
        },
    },
    {
        releaseId: PAYOUT_METHOD_RELEASE_ID,
        approvalMode: 'SOLO_MAINTAINER_BOUNDED_PAYOUT_METHOD_REPAIR',
        manifestPath: PAYOUT_METHOD_MANIFEST_PATH,
        manifestSha256: PAYOUT_METHOD_MANIFEST_SHA256,
        candidateSourceCommitSha: PAYOUT_METHOD_SOURCE_COMMIT_SHA,
        target: PAYOUT_METHOD_TARGET,
        artifacts: PAYOUT_METHOD_SOLO_ARTIFACTS,
        sourcePaths: [
            PAYOUT_METHOD_MANIFEST_PATH,
            INVITATION_REDEEMER_MANIFEST_PATH,
            INVITATION_REDEEMER_BASE_MANIFEST_PATH,
            SELLER_CATALOG_FORWARD_BASE_MANIFEST_PATH,
        ],
        sourceFileHashes: {
            [INVITATION_REDEEMER_MANIFEST_PATH]: INVITATION_REDEEMER_MANIFEST_SHA256,
            [INVITATION_REDEEMER_BASE_MANIFEST_PATH]: INVITATION_REDEEMER_BASE_MANIFEST_SHA256,
            [SELLER_CATALOG_FORWARD_BASE_MANIFEST_PATH]: SELLER_CATALOG_FORWARD_BASE_MANIFEST_SHA256,
        },
        sourceFiles: {
            'scripts/migrations/20261020_store_hub_payout_method_contract_repair.sql': '3d7f6b5b0fe07fbc38cc72eaf7fee040585691d40b190435244ee094a293943c',
            'scripts/release/release-manifest-v14-store-hub-payout-method-repair-candidate.cjs': PAYOUT_METHOD_MANIFEST_SHA256,
        },
    },
    {
        releaseId: MANAGER_PAYOUT_RELEASE_ID,
        approvalMode: 'SOLO_MAINTAINER_BOUNDED_MANAGER_PAYOUT_SCHEMA',
        manifestPath: MANAGER_PAYOUT_MANIFEST_PATH,
        manifestSha256: MANAGER_PAYOUT_MANIFEST_SHA256,
        target: MANAGER_PAYOUT_TARGET,
        artifacts: MANAGER_PAYOUT_SOLO_ARTIFACTS,
        sourcePaths: [MANAGER_PAYOUT_MANIFEST_PATH, BASE_MANIFEST_PATH],
    },
    {
        releaseId: NOTIFICATION_TYPE_RELEASE_ID,
        approvalMode: 'SOLO_MAINTAINER_BOUNDED_NOTIFICATION_TYPE_CHECK',
        manifestPath: NOTIFICATION_TYPE_MANIFEST_PATH,
        manifestSha256: NOTIFICATION_TYPE_MANIFEST_SHA256,
        target: NOTIFICATION_TYPE_TARGET,
        artifacts: NOTIFICATION_TYPE_SOLO_ARTIFACTS,
        extraChecks: NOTIFICATION_TYPE_CANDIDATE_EXTRA_CHECKS,
        sourcePaths: [NOTIFICATION_TYPE_MANIFEST_PATH, BASE_MANIFEST_PATH, NOTIFICATION_TYPE_CANDIDATE_POLICY_PATH],
    },
    {
        releaseId: NOTIFICATION_TYPE_REPAIR_RELEASE_ID,
        approvalMode: 'SOLO_MAINTAINER_BOUNDED_NOTIFICATION_TYPE_CHECK_REPAIR',
        manifestPath: NOTIFICATION_TYPE_REPAIR_MANIFEST_PATH,
        manifestSha256: NOTIFICATION_TYPE_REPAIR_MANIFEST_SHA256,
        target: NOTIFICATION_TYPE_REPAIR_TARGET,
        artifacts: NOTIFICATION_TYPE_REPAIR_SOLO_ARTIFACTS,
        extraChecks: NOTIFICATION_TYPE_CANDIDATE_EXTRA_CHECKS,
        sourcePaths: [NOTIFICATION_TYPE_REPAIR_MANIFEST_PATH, BASE_MANIFEST_PATH, NOTIFICATION_TYPE_CANDIDATE_POLICY_PATH, NOTIFICATION_TYPE_REPAIR_MIGRATION_PATH, path.resolve(__dirname, '../../server.cjs'), path.resolve(__dirname, '../../backend/src/database/schemaCoverage.cjs')],
    },
    {
        releaseId: TIMER_RELEASE_ID,
        approvalMode: 'SOLO_MAINTAINER_BOUNDED_ESCROW_REVIEW_TIMER_ACTIVE_DELIVERY',
        manifestPath: TIMER_MANIFEST_PATH,
        manifestSha256: TIMER_MANIFEST_SHA256,
        target: TIMER_TARGET,
        artifacts: TIMER_SOLO_ARTIFACTS,
        extraChecks: TIMER_CANDIDATE_EXTRA_CHECKS,
        sourcePaths: [TIMER_MANIFEST_PATH, TIMER_CANDIDATE_POLICY_PATH, TIMER_SOLO_RELEASE_CONTROLS_PATH],
    },
];

function soloProfileFor({ releaseId, approvalMode, manifest }) {
    const candidateId = releaseId ?? manifest?.RELEASE_ID;
    const profile = SOLO_PROFILES.find((item) => item.releaseId === candidateId
        && (!approvalMode || item.approvalMode === approvalMode));
    if (!profile) throw new Error('solo-maintainer mode is limited to an explicitly allowlisted release candidate.');
    return profile;
}

function getSoloReleaseProfile(manifest) {
    const profile = soloProfileFor({ manifest });
    return { extraChecks: profile.extraChecks };
}

function getSoloSourcePaths(manifest) {
    const profile = soloProfileFor({ manifest });
    return profile.sourcePaths
        ?? Object.keys(profile.sourceFiles ?? {}).map((sourcePath) => path.resolve(__dirname, '../..', sourcePath));
}

function assertCandidateSourceIncluded({ candidateSourceCommitSha, releaseCommitSha, sourceFiles }) {
    if (!/^[a-f0-9]{40}$/i.test(candidateSourceCommitSha) || !/^[a-f0-9]{40}$/i.test(releaseCommitSha)) {
        throw new Error('candidate source and release-control commits must be full Git SHAs.');
    }
    if (!sourceFiles || typeof sourceFiles !== 'object' || Array.isArray(sourceFiles) || Object.keys(sourceFiles).length === 0) {
        throw new Error('candidate source inclusion requires an explicit source-file hash allowlist.');
    }
    const repoRoot = path.resolve(__dirname, '../..');
    for (const [sourcePath, expectedSha256] of Object.entries(sourceFiles)) {
        const absolutePath = path.resolve(repoRoot, sourcePath);
        const relativePath = path.relative(repoRoot, absolutePath);
        if (relativePath === '..' || relativePath.startsWith(`..${path.sep}`) || path.isAbsolute(relativePath)) {
            throw new Error('candidate source-file allowlist must remain inside the repository.');
        }
        if (!/^[a-f0-9]{64}$/i.test(expectedSha256)) throw new Error('candidate source-file hash allowlist is invalid.');
        const source = spawnSync('git', ['show', `${releaseCommitSha}:${relativePath.replaceAll(path.sep, '/')}`], {
            cwd: repoRoot, encoding: null, windowsHide: true, maxBuffer: 8 * 1024 * 1024,
        });
        if (source.error || source.status !== 0 || !Buffer.isBuffer(source.stdout)) {
            throw new Error(`candidate source file is absent from the release-control commit: ${relativePath}`);
        }
        const actualSha256 = crypto.createHash('sha256').update(source.stdout).digest('hex');
        if (actualSha256 !== expectedSha256.toLowerCase()) {
            throw new Error(`candidate source file differs from the fixed candidate revision: ${relativePath}`);
        }
    }
    return { contentVerified: true, fileCount: Object.keys(sourceFiles).length };
}

function requireText(value, label) {
    if (typeof value !== 'string' || value.trim() === '') throw new Error(`${label} is required.`);
    return value.trim();
}

function parseTime(value, label) {
    const parsed = Date.parse(requireText(value, label));
    if (!Number.isFinite(parsed)) throw new Error(`${label} must be a valid ISO-8601 timestamp.`);
    return parsed;
}

function sameTarget(left, right) {
    return String(left?.host ?? '').toLowerCase() === String(right?.host ?? '').toLowerCase()
        && String(left?.database ?? '') === String(right?.database ?? '');
}

function assertSoloEligibleManifest(manifest) {
    const profile = soloProfileFor({ manifest });
    if (path.resolve(manifest.manifestPath ?? '') !== profile.manifestPath) throw new Error('solo-maintainer mode requires the committed allowlisted candidate manifest path.');

    const base = require(BASE_MANIFEST_PATH);
    const artifacts = manifest.ARTIFACTS;
    if (!Array.isArray(artifacts) || artifacts.length !== base.ARTIFACTS.length + profile.artifacts.length) {
        throw new Error('solo-maintainer candidate artifact count does not match its approved bounded release scope.');
    }
    for (let index = 0; index < base.ARTIFACTS.length; index += 1) {
        const expected = base.ARTIFACTS[index];
        const actual = artifacts[index];
        if (actual.order !== expected.order || actual.version !== expected.version || actual.file !== expected.file
            || actual.checksum !== expected.checksum || actual.ledger !== expected.ledger
            || (actual.handledBy ?? null) !== (expected.handledBy ?? null)) {
            throw new Error(`solo-maintainer candidate changes or reorders base artifact ${expected.order}.`);
        }
    }
    for (let index = 0; index < profile.artifacts.length; index += 1) {
        const expected = profile.artifacts[index];
        const actual = artifacts[base.ARTIFACTS.length + index];
        if (actual.order !== expected.order || actual.version !== expected.version || actual.file !== expected.file || actual.checksum !== expected.checksum
            || actual.ledger !== (expected.ledger ?? 'release') || actual.handledBy !== (expected.handledBy ?? 'runner')
            || actual.allowReconcile !== (expected.allowReconcile ?? false)) {
            throw new Error(`solo-maintainer candidate artifact ${expected.order} is outside its approved bounded scope.`);
        }
    }
    if (JSON.stringify(manifest.MUTATIONS) !== JSON.stringify(base.MUTATIONS)
        || JSON.stringify(manifest.EXTRA_CHECKS) !== JSON.stringify(profile.extraChecks ?? base.EXTRA_CHECKS)) {
        throw new Error('solo-maintainer candidate may not change the base mutation inventory or its explicitly allowlisted verification checks.');
    }
    getReadOnlyMutationQueries(manifest.MUTATIONS);
    if (profile.manifestSha256 && sha256File(profile.manifestPath) !== profile.manifestSha256) {
        throw new Error('solo-maintainer candidate manifest bytes do not match the explicitly approved SHA-256.');
    }
    for (const [sourcePath, expectedSha256] of Object.entries(profile.sourceFileHashes ?? {})) {
        if (sha256File(sourcePath) !== expectedSha256) {
            throw new Error(`solo-maintainer candidate dependency bytes do not match the explicitly approved SHA-256: ${path.basename(sourcePath)}.`);
        }
    }
    return { baseArtifactCount: base.ARTIFACTS.length, soloArtifactCount: profile.artifacts.length };
}

function sha256File(filePath) {
    const canonicalText = fs.readFileSync(filePath, 'utf8').replace(/\r\n/g, '\n');
    return crypto.createHash('sha256').update(canonicalText, 'utf8').digest('hex');
}

function getReadOnlyMutationQueries(mutations) {
    if (!Array.isArray(mutations) || mutations.length === 0) throw new Error('solo-maintainer mode requires the manifest mutation-candidate inventory.');
    const ids = new Set();
    return mutations.map((mutation) => {
        const id = requireText(mutation?.id, 'mutation candidate id');
        if (ids.has(id)) throw new Error(`duplicate mutation candidate id: ${id}.`);
        ids.add(id);
        const sql = requireText(mutation?.sql, `mutation candidate ${id} SQL`);
        if (!/^SELECT\b/i.test(sql) || /;\s*\S/.test(sql)) throw new Error(`mutation candidate ${id} must be a single read-only SELECT.`);
        return { id, sql };
    });
}

function assertMutationCandidateCountsUnchanged(beforeCounts, afterCounts) {
    const toMap = (counts, label) => {
        if (!Array.isArray(counts)) throw new Error(`${label} mutation-candidate counts must be an array.`);
        const map = new Map();
        for (const item of counts) {
            const id = requireText(item?.id, `${label} mutation-candidate id`);
            const count = String(item?.count ?? '');
            if (!/^\d+$/.test(count)) throw new Error(`${label} mutation-candidate ${id} count must be a non-negative integer.`);
            if (map.has(id)) throw new Error(`${label} mutation-candidate inventory contains duplicate id ${id}.`);
            map.set(id, BigInt(count).toString());
        }
        return map;
    };
    const before = toMap(beforeCounts, 'preflight');
    const after = toMap(afterCounts, 'postflight');
    if (before.size !== after.size || [...before.keys()].some((id) => !after.has(id))) {
        throw new Error('declared mutation-candidate inventory changed during the schema-only release.');
    }
    const changed = [...before.keys()].filter((id) => before.get(id) !== after.get(id));
    if (changed.length) {
        throw new Error(`declared mutation-candidate counts changed during the schema-only release: ${changed.map((id) => `${id}=${before.get(id)}->${after.get(id)}`).join(', ')}.`);
    }
    return [...after].map(([id, count]) => ({ id, count }));
}

function validateSoloMaintainerEvidence(evidence, context) {
    const { allowSoloFlag, releaseId, manifestHash, target, manifest, now = Date.now(), currentCommitSha, sourceTreeClean } = context;
    if (!allowSoloFlag) throw new Error('solo-maintainer evidence requires the explicit --allow-solo-maintainer-exception flag.');
    const profile = soloProfileFor({ releaseId, approvalMode: evidence.approvalMode, manifest });
    if (evidence.schemaVersion !== 2) {
        throw new Error('solo-maintainer evidence must use schemaVersion 2.');
    }
    assertSoloEligibleManifest(manifest);
    if (evidence.releaseId !== releaseId || releaseId !== profile.releaseId) throw new Error('solo-maintainer evidence releaseId does not match the allowlisted release.');
    if (String(evidence.manifestSha256 ?? '').toLowerCase() !== manifestHash) throw new Error('solo-maintainer evidence manifestSha256 does not match the selected manifest.');
    if (profile.manifestSha256 && manifestHash !== profile.manifestSha256) throw new Error('solo-maintainer manifestSha256 does not match the candidate-specific allowlist.');
    const commitSha = requireText(evidence.releaseCommitSha, 'releaseCommitSha');
    if (!/^[a-f0-9]{40}$/i.test(commitSha) || commitSha.toLowerCase() !== String(currentCommitSha ?? '').toLowerCase()) {
        throw new Error('releaseCommitSha must match the current checked-out commit.');
    }
    if (profile.candidateSourceCommitSha) {
        if (String(evidence.candidateSourceCommitSha ?? '').toLowerCase() !== profile.candidateSourceCommitSha) {
            throw new Error('candidateSourceCommitSha does not match the identified readiness candidate source commit.');
        }
        assertCandidateSourceIncluded({
            candidateSourceCommitSha: profile.candidateSourceCommitSha,
            releaseCommitSha: commitSha,
            sourceFiles: profile.sourceFiles,
        });
    }
    if (sourceTreeClean !== true) throw new Error('candidate manifest or migration source differs from the checked-out commit.');
    if (!sameTarget(evidence.target, target)) throw new Error('solo-maintainer evidence target does not match the resolved hosted target.');
    if (profile.target && !sameTarget(evidence.target, profile.target)) throw new Error('solo-maintainer evidence target is outside the candidate-specific target allowlist.');

    const startAt = parseTime(evidence.releaseWindow?.startAt, 'releaseWindow.startAt');
    const endAt = parseTime(evidence.releaseWindow?.endAt, 'releaseWindow.endAt');
    if (startAt >= endAt || now < startAt || now > endAt || endAt - startAt > MAX_RELEASE_WINDOW_MS) {
        throw new Error('solo-maintainer release window must be active and no longer than four hours.');
    }

    const exception = evidence.soloMaintainerException;
    if (evidence.approvals && Object.keys(evidence.approvals).length > 0) {
        throw new Error('solo-maintainer mode must not contain standard multi-person approval claims.');
    }
    if (exception?.status !== 'ACCEPTED') throw new Error('soloMaintainerException.status must be ACCEPTED.');
    const maintainerName = requireText(exception.maintainer?.name, 'soloMaintainerException.maintainer.name');
    if (exception.maintainer?.soleMaintainerConfirmed !== true) throw new Error('soleMaintainerConfirmed must be true.');
    requireText(exception.maintainer?.unavailabilityReason, 'soloMaintainerException.maintainer.unavailabilityReason');
    requireText(exception.maintainer?.evidenceReference, 'soloMaintainerException.maintainer.evidenceReference');

    const risk = exception.riskAcceptance;
    if (risk?.decision !== 'ACCEPTED' || risk?.acceptedResidualRisk !== true) throw new Error('explicit residual-risk acceptance is required.');
    const acceptedAt = parseTime(risk.acceptedAt, 'soloMaintainerException.riskAcceptance.acceptedAt');
    if (acceptedAt > now || acceptedAt > startAt) throw new Error('risk acceptance must be recorded before the release window starts.');
    requireText(risk.evidenceReference, 'soloMaintainerException.riskAcceptance.evidenceReference');
    const acceptedScope = risk.scope;
    if (acceptedScope?.releaseId !== releaseId || String(acceptedScope?.manifestSha256 ?? '').toLowerCase() !== manifestHash
        || !sameTarget(acceptedScope?.target, target)
        || parseTime(acceptedScope?.releaseWindow?.startAt, 'riskAcceptance.scope.releaseWindow.startAt') !== startAt
        || parseTime(acceptedScope?.releaseWindow?.endAt, 'riskAcceptance.scope.releaseWindow.endAt') !== endAt) {
        throw new Error('riskAcceptance.scope must bind the exact release, manifest, target, and window.');
    }

    const roles = exception.roleAssignments;
    for (const role of ['releaseOperator', 'rollbackDecisionOwner', 'supportRecoveryOwner']) {
        const assignment = roles?.[role];
        if (requireText(assignment?.name, `soloMaintainerException.roleAssignments.${role}.name`).toLowerCase() !== maintainerName.toLowerCase()) {
            throw new Error(`${role} must explicitly name the sole maintainer for this exception.`);
        }
    }
    for (const role of ['independentReviewer', 'auditReviewer']) {
        const review = exception.unavailableReviews?.[role];
        if (review?.status !== 'UNAVAILABLE') throw new Error(`${role} must be recorded as UNAVAILABLE for solo-maintainer mode.`);
        requireText(review.reason, `soloMaintainerException.unavailableReviews.${role}.reason`);
        if (review.name || review.decision === 'APPROVED') throw new Error(`${role} cannot be represented as an approval in solo-maintainer mode.`);
    }

    const checks = exception.compensatingChecks;
    const checkRef = (check, label) => {
        if (check?.status !== 'PASS') throw new Error(`${label}.status must be PASS.`);
        return requireText(check.evidenceReference, `${label}.evidenceReference`);
    };
    const ci = checks?.ci;
    checkRef(ci, 'soloMaintainerException.compensatingChecks.ci');
    if (String(ci.commitSha ?? '').toLowerCase() !== commitSha.toLowerCase()) throw new Error('CI evidence commitSha must match releaseCommitSha.');
    checkRef(checks?.isolatedReplay, 'soloMaintainerException.compensatingChecks.isolatedReplay');
    if (String(checks.isolatedReplay.sourceDumpSha256 ?? '').toLowerCase() !== String(evidence.backup?.sha256 ?? '').toLowerCase()
        || String(checks.isolatedReplay.manifestSha256 ?? '').toLowerCase() !== manifestHash) {
        throw new Error('isolated replay evidence must bind the exact backup and candidate manifest.');
    }
    const t0 = checks?.hostedT0;
    checkRef(t0, 'soloMaintainerException.compensatingChecks.hostedT0');
    if (!sameTarget(t0.target, target)) throw new Error('hosted T0 evidence target does not match the release target.');
    const t0At = parseTime(t0.capturedAt, 'soloMaintainerException.compensatingChecks.hostedT0.capturedAt');
    if (t0At > now || now - t0At > MAX_T0_AGE_MS || t0At < startAt) throw new Error('hosted T0 must be from this active window and no more than 15 minutes old.');
    const selfReview = checks?.selfReview;
    checkRef(selfReview, 'soloMaintainerException.compensatingChecks.selfReview');
    const selfReviewAt = parseTime(selfReview.completedAt, 'soloMaintainerException.compensatingChecks.selfReview.completedAt');
    if (selfReviewAt > now || selfReviewAt > startAt) throw new Error('self-review checklist must be complete before the release window starts.');
    checkRef(checks?.recoveryPlan, 'soloMaintainerException.compensatingChecks.recoveryPlan');
    requireText(checks.recoveryPlan.recoveryPointReference, 'soloMaintainerException.compensatingChecks.recoveryPlan.recoveryPointReference');

    return {
        mode: profile.approvalMode,
        maintainerName,
        baseArtifactCount: manifest.ARTIFACTS.length - profile.artifacts.length,
        soloArtifactCount: profile.artifacts.length,
    };
}

module.exports = {
    MAX_RELEASE_WINDOW_MS,
    MAX_T0_AGE_MS,
    SOLO_RELEASE_ID,
    READINESS_RELEASE_ID,
    READINESS_MANIFEST_SHA256,
    READINESS_SOURCE_COMMIT_SHA,
    ESCROW_FEE_RELEASE_ID,
    SELLER_CATALOG_REPAIR_RELEASE_ID,
    SELLER_CATALOG_FORWARD_RELEASE_ID,
    INVITATION_REDEEMER_RELEASE_ID,
    PAYOUT_METHOD_RELEASE_ID,
    MANAGER_PAYOUT_RELEASE_ID,
    NOTIFICATION_TYPE_RELEASE_ID,
    NOTIFICATION_TYPE_REPAIR_RELEASE_ID,
    TIMER_RELEASE_ID,
    getSoloSourcePaths,
    getSoloReleaseProfile,
    assertCandidateSourceIncluded,
    assertSoloEligibleManifest,
    assertMutationCandidateCountsUnchanged,
    getReadOnlyMutationQueries,
    validateSoloMaintainerEvidence,
};
