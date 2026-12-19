const express = require('express');
const authRoutes = require('../modules/auth/auth.routes');
const usersRoutes = require('../modules/users/users.routes');
const employeesRoutes = require('../modules/employees/employees.routes');
const customersRoutes = require('../modules/customers/customers.routes');
const categoriesRoutes = require('../modules/categories/categories.routes');
const brandsRoutes = require('../modules/brands/brands.routes');
const productsRoutes = require('../modules/products/products.routes');
const inventoryRoutes = require('../modules/inventory/inventory.routes');
const offersRoutes = require('../modules/offers/offers.routes');
const salesRoutes = require('../modules/sales/sales.routes');
const loyaltyRoutes = require('../modules/loyalty/loyalty.routes');
const trialsRoutes = require('../modules/trials/trials.routes');
const feedbackRoutes = require('../modules/feedback/feedback.routes');
const whatsappRoutes = require('../modules/whatsapp/whatsapp.routes');
const analyticsRoutes = require('../modules/analytics/analytics.routes');
const settingsRoutes = require('../modules/settings/settings.routes');

const router = express.Router();

router.use('/auth', authRoutes);
router.use('/users', usersRoutes);
router.use('/employees', employeesRoutes);
router.use('/customers', customersRoutes);
router.use('/categories', categoriesRoutes);
router.use('/brands', brandsRoutes);
router.use('/products', productsRoutes);
router.use('/inventory', inventoryRoutes);
router.use('/offers', offersRoutes);
router.use('/sales', salesRoutes);
router.use('/loyalty', loyaltyRoutes);
router.use('/trials', trialsRoutes);
router.use('/feedback', feedbackRoutes);
router.use('/whatsapp', whatsappRoutes);
router.use('/analytics', analyticsRoutes);
router.use('/settings', settingsRoutes);

module.exports = router;
