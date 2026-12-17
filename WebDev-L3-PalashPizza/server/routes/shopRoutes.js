const express = require('express');
const { protect, adminOnly } = require('../middleware/authMiddleware');
const {
  listInventory,
  listMenu,
  listOrders,
  updateStatus,
  cancelOrder,
  restock
} = require('../controllers/shopController');
const {
  getManagedPizzas,
  createPizza,
  updatePizza,
  updatePizzaAvailability,
  deletePizza,
} = require('../controllers/pizzaController');
const { createOrder } = require('../controllers/checkoutController');
const { validateBody, rateLimit } = require('../middleware/requestSecurity');
const router = express.Router();
router.get('/inventory', listInventory);
router.get('/menu', listMenu);

router.get(
  '/menu/manage',
  protect,
  adminOnly,
  getManagedPizzas
);


router.post(
  '/menu',
  protect,
  adminOnly,
  rateLimit({ max: 20 }),
  validateBody([
    'name',
    'category',
    'badge',
    'description',
    'image',
    'ingredients'
  ]),
  createPizza
);


router.put(
  '/menu/:id',
  protect,
  adminOnly,
  validateBody([
    'name',
    'category',
    'badge',
    'description',
    'image',
    'ingredients'
  ]),
  updatePizza
);


router.patch(
  '/menu/:id/availability',
  protect,
  adminOnly,
  validateBody(['isAvailable']),
  updatePizzaAvailability
);


router.delete(
  '/menu/:id',
  protect,
  adminOnly,
  deletePizza
);
router.post('/orders/payment', rateLimit({ max: 20 }), protect, validateBody(['items', 'pizzas', 'delivery', 'paymentMethod', 'idempotencyKey']), createOrder);
router.get('/orders', protect, listOrders);

router.patch(
  '/orders/:id/cancel',
  protect,
  rateLimit({ max: 10 }),
  validateBody(['reason']),
  cancelOrder
);

router.patch(
  '/orders/:id/status',
  protect,
  adminOnly,
  validateBody(['status']),
  updateStatus
);
router.patch('/inventory/:id', protect, adminOnly, validateBody(['stock', 'threshold']), restock);
module.exports = router;
