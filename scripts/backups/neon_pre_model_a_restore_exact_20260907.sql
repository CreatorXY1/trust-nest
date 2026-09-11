-- Pre-Migration Exact State Restoration Script
-- Generated at: 2026-09-07T15:55:08.471Z

BEGIN;

UPDATE users SET admin_role = 'ACCESS_CONTROL_ADMIN', admin_department = 'PAYMENTS_AND_FINANCE' WHERE id = '0e645a4d-212f-4991-940e-e5b34ff387d5';
UPDATE users SET admin_role = 'ACCESS_CONTROL_ADMIN', admin_department = 'PAYMENTS_AND_FINANCE' WHERE id = '26c4f2bf-5056-4eed-bd48-8b7b55b2ec85';
UPDATE users SET admin_role = 'ACCESS_CONTROL_ADMIN', admin_department = 'BUYER_SUPPORT_AND_CUSTOMER_SERVICE' WHERE id = '27b17849-6397-4bc5-a424-b432ddd8f42a';
UPDATE users SET admin_role = 'ACCESS_CONTROL_ADMIN', admin_department = 'SELLER_MANAGEMENT_AND_VENDOR_RELATIONS' WHERE id = '3cb5edcd-4cc8-40ee-a87f-0d042de76c77';
UPDATE users SET admin_role = 'ACCESS_CONTROL_ADMIN', admin_department = 'MARKETING_AND_GROWTH' WHERE id = '5083eb12-c21d-42d0-8337-ab531620fcd8';
UPDATE users SET admin_role = 'ACCESS_CONTROL_ADMIN', admin_department = 'LEGAL_AND_COMPLIANCE' WHERE id = '86ff9cd5-36a1-4879-9cbc-b641cb3313d5';
UPDATE users SET admin_role = 'ACCESS_CONTROL_ADMIN', admin_department = 'LOGISTICS_AND_FULFILLMENT' WHERE id = '975c3e2b-a94f-43c3-8d2a-d3aa3b2a2c22';
UPDATE users SET admin_role = 'ACCESS_CONTROL_ADMIN', admin_department = 'PRODUCT_AND_CATEGORY_MANAGEMENT' WHERE id = 'ca7b388f-9545-47f9-b015-8dcb557541fa';
UPDATE admin_codes SET admin_role = 'ACCESS_CONTROL_ADMIN', code_department = 'PAYMENTS_AND_FINANCE' WHERE id = '288b2eaa-d3d7-4e63-940e-d37d0daf25cf';
UPDATE admin_codes SET admin_role = 'ACCESS_CONTROL_ADMIN', code_department = 'PRODUCT_AND_CATEGORY_MANAGEMENT' WHERE id = '2f876928-195a-4eb7-8ee9-aec928b675f8';
UPDATE admin_codes SET admin_role = 'ACCESS_CONTROL_ADMIN', code_department = 'TECHNOLOGY_AND_DEVELOPMENT' WHERE id = '3cba3eb4-a6e3-4501-8547-4defcce199cb';
UPDATE admin_codes SET admin_role = 'ACCESS_CONTROL_ADMIN', code_department = 'LEGAL_AND_COMPLIANCE' WHERE id = '45518693-e833-44b2-a179-0ca38911121a';
UPDATE admin_codes SET admin_role = 'ACCESS_CONTROL_ADMIN', code_department = 'SELLER_MANAGEMENT_AND_VENDOR_RELATIONS' WHERE id = '471dd9ce-f5a7-4181-a441-f4167188a94b';
UPDATE admin_codes SET admin_role = 'ACCESS_CONTROL_ADMIN', code_department = 'LEGAL_AND_COMPLIANCE' WHERE id = '48ddbdde-0190-4de9-86d9-736d4427e10d';
UPDATE admin_codes SET admin_role = 'ACCESS_CONTROL_ADMIN', code_department = 'LEGAL_AND_COMPLIANCE' WHERE id = '5cc84829-ecb2-4d22-853f-f832325b1283';
UPDATE admin_codes SET admin_role = 'ACCESS_CONTROL_ADMIN', code_department = 'PRODUCT_AND_CATEGORY_MANAGEMENT' WHERE id = '8d097674-ab9b-4ce0-aa51-788acce96f48';
UPDATE admin_codes SET admin_role = 'ACCESS_CONTROL_ADMIN', code_department = 'BUYER_SUPPORT_AND_CUSTOMER_SERVICE' WHERE id = '8fb55541-beb3-4834-9c58-fb7c9c095a9c';
UPDATE admin_codes SET admin_role = 'ACCESS_CONTROL_ADMIN', code_department = 'SELLER_MANAGEMENT_AND_VENDOR_RELATIONS' WHERE id = 'a9654122-06e9-4631-a1b1-c2546167c9c1';
UPDATE admin_codes SET admin_role = 'ACCESS_CONTROL_ADMIN', code_department = 'PRODUCT_AND_CATEGORY_MANAGEMENT' WHERE id = 'b3378b8f-3e12-4216-b156-76d67b8f8084';
UPDATE admin_codes SET admin_role = 'ACCESS_CONTROL_ADMIN', code_department = 'SELLER_MANAGEMENT_AND_VENDOR_RELATIONS' WHERE id = 'b8db323d-f677-498a-99ca-a9b04b39caf9';
UPDATE admin_codes SET admin_role = 'ACCESS_CONTROL_ADMIN', code_department = 'TECHNOLOGY_AND_DEVELOPMENT' WHERE id = 'c8445308-07f1-452b-b71a-a3b9d0407fda';
UPDATE admin_codes SET admin_role = 'ACCESS_CONTROL_ADMIN', code_department = 'MARKETING_AND_GROWTH' WHERE id = 'd9ae9440-334e-4b1a-a64f-535e82879f1f';
UPDATE admin_codes SET admin_role = 'ACCESS_CONTROL_ADMIN', code_department = 'PAYMENTS_AND_FINANCE' WHERE id = 'f1a8283c-89de-43ee-9c62-0bb5b5585f99';
UPDATE admin_codes SET admin_role = 'ACCESS_CONTROL_ADMIN', code_department = 'LOGISTICS_AND_FULFILLMENT' WHERE id = 'f5b76b46-5721-4452-9c19-bc883b636d22';

COMMIT;
