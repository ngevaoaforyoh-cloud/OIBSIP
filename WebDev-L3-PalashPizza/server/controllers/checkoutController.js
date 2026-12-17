const crypto = require('node:crypto');
const mongoose = require('mongoose');
const Inventory = require('../models/Inventory');
const Pizza = require('../models/Pizza');
const Order = require('../models/Order');
const { validateCheckout } = require('../utils/orderValidation');
const { validateCartCheckout } = require('../utils/cartValidation');
const { decrementStockAtomically } = require('../utils/inventoryService');

const requestFingerprint = (payload, paymentMethod, delivery) => crypto
  .createHash('sha256')
  .update(JSON.stringify({ payload, paymentMethod, delivery: delivery || null }))
  .digest('hex');

const publicOrder = (order) => {
  const safeOrder = order.toObject();
  delete safeOrder.idempotencyKey;
  delete safeOrder.requestFingerprint;
  return safeOrder;
};

const validateCatalogSelection = (ingredients, ingredientIds) => {
  if (ingredients.length !== ingredientIds.length) throw Object.assign(new Error('An ingredient is unavailable'), { status: 400 });
  for (const category of ['base', 'sauce', 'cheese']) {
    if (ingredients.filter((item) => item.category === category).length !== 1) {
      throw Object.assign(new Error(`Select exactly one ${category}`), { status: 400 });
    }
  }
  if (ingredients.some((item) => item.stock < 1)) throw Object.assign(new Error('An ingredient is out of stock'), { status: 409 });
};

const findIdempotentOrder = async (OrderModel, userId, idempotencyKey, fingerprint) => {
  const existing = await OrderModel.findOne({ user: userId, idempotencyKey }).select('+requestFingerprint');
  if (!existing) return null;
  if (existing.requestFingerprint !== fingerprint) throw Object.assign(new Error('This checkout key was already used for a different order'), { status: 409 });
  return existing;
};

const duplicateResponse = (res, order) => res.status(200).json({
  order: publicOrder(order),
  duplicate: true,
  demonstration: order.paymentMethod === 'simulated_online',
  message: order.paymentMethod === 'simulated_online'
    ? 'This demonstration order was already placed. No real payment was processed.'
    : 'This order was already placed. No additional stock was deducted.',
});

const createOrderHandler = ({
  mongooseClient = mongoose,
  InventoryModel = Inventory,
  PizzaModel = Pizza,
  OrderModel = Order,
  deductStock = decrementStockAtomically
} = {}) => async (req, res, next) => {
  let session;
  try {
    const { paymentMethod, idempotencyKey } = req.body;
    const isCartOrder = req.body.pizzas !== undefined;
    if (isCartOrder === (req.body.items !== undefined)) throw Object.assign(new Error('Submit either cart pizzas or custom ingredient items'), { status: 400 });
    const cart = isCartOrder ? validateCartCheckout(req.body) : null;
    const ingredientIds = isCartOrder ? null : validateCheckout(req.body);
    const fingerprintPayload = cart ? cart.pizzas : ingredientIds;
    const fingerprint = requestFingerprint(fingerprintPayload, paymentMethod, cart?.delivery);
    const prior = await findIdempotentOrder(OrderModel, req.user._id, idempotencyKey, fingerprint);
    if (prior) return duplicateResponse(res, prior);

    session = await mongooseClient.startSession();
    let order;
    let duplicate = false;
    await session.withTransaction(async () => {
      const repeated = await OrderModel.findOne({ user: req.user._id, idempotencyKey }).select('+requestFingerprint').session(session);
      if (repeated) {
        if (repeated.requestFingerprint !== fingerprint) throw Object.assign(new Error('This checkout key was already used for a different order'), { status: 409 });
        order = repeated;
        duplicate = true;
        return;
      }

      let orderItems;
      let total;
      let stockRequirements;
      if (isCartOrder) {
  const menuSlugs = [
    ...new Set(
      cart.pizzas
        .filter((pizza) => pizza.productId !== 'custom')
        .map((pizza) => pizza.productId)
    )
  ];

  const customIds = [
    ...new Set(
      cart.pizzas.flatMap((pizza) => pizza.ingredients || [])
    )
  ];

  // Retrieve pizzas from MongoDB.
  const pizzas = menuSlugs.length
    ? await PizzaModel.find({
        slug: { $in: menuSlugs },
        isAvailable: true
      })
        .populate('ingredients')
        .session(session)
    : [];

  const pizzaBySlug = new Map(
    pizzas.map((pizza) => [pizza.slug, pizza])
  );

  if (menuSlugs.some((slug) => !pizzaBySlug.has(slug))) {
    throw Object.assign(
      new Error('A pizza is unavailable or no longer exists. Refresh your menu.'),
      { status: 409 }
    );
  }

  // Retrieve custom pizza ingredients.
  const customIngredients = customIds.length
    ? await InventoryModel.find({
        _id: { $in: customIds }
      }).session(session)
    : [];

  const customById = new Map(
    customIngredients.map((item) => [String(item._id), item])
  );

  if (customIds.some((id) => !customById.has(id))) {
    throw Object.assign(
      new Error('A selected ingredient is unavailable'),
      { status: 409 }
    );
  }

  const requirements = new Map();

  orderItems = cart.pizzas.map((cartPizza) => {
    let pizzaName;
    let pizzaImage;
    let ingredientRows;

    if (cartPizza.productId === 'custom') {
      ingredientRows = cartPizza.ingredients.map(
        (id) => customById.get(id)
      );

      validateCatalogSelection(
        ingredientRows,
        cartPizza.ingredients
      );

      pizzaName = 'Your custom pizza';

      pizzaImage =
        'https://images.unsplash.com/photo-1579751626657-72bc17010498?auto=format&fit=crop&w=1000&q=85';

    } else {
      const pizza = pizzaBySlug.get(cartPizza.productId);

      ingredientRows = pizza.ingredients.filter(Boolean);

      if (
        ingredientRows.length !== pizza.ingredients.length ||
        ingredientRows.length < 3
      ) {
        throw Object.assign(
          new Error(`The ingredients for ${pizza.name} are incomplete`),
          { status: 409 }
        );
      }

      validateCatalogSelection(
        ingredientRows,
        ingredientRows.map((item) => String(item._id))
      );

      pizzaName = pizza.name;
      pizzaImage = pizza.image;
    }

    const unitPrice = ingredientRows.reduce(
      (sum, item) => sum + item.price,
      0
    );

    for (const item of ingredientRows) {
      const id = String(item._id);
      const existing = requirements.get(id);

      requirements.set(id, {
        item,
        quantity: (existing?.quantity || 0) + cartPizza.quantity
      });
    }

    return {
      productId: cartPizza.productId,
      name: pizzaName,
      image: pizzaImage,
      quantity: cartPizza.quantity,
      unitPrice,
      ingredients: ingredientRows.map((item) => ({
        ingredient: item._id,
        name: item.name,
        category: item.category,
        quantity: 1,
        unitPrice: item.price
      }))
    };
  });

  stockRequirements = [...requirements.values()];

  if (
    stockRequirements.some(
      ({ item, quantity }) => item.stock < quantity
    )
  ) {
    throw Object.assign(
      new Error('A menu item has insufficient ingredient stock'),
      { status: 409 }
    );
  }

  total = Math.round(
    orderItems.reduce(
      (sum, item) => sum + item.unitPrice * item.quantity,
      0
    ) * 100
  ) / 100;
      } else {
        const ingredients = await InventoryModel.find({ _id: { $in: ingredientIds } }).session(session);


validateCatalogSelection(ingredients, ingredientIds);
        orderItems = ingredients.map((item) => ({ ingredient: item._id, name: item.name, category: item.category, quantity: 1, unitPrice: item.price }));
        stockRequirements = ingredients.map((item) => ({ item, quantity: 1 }));
        total = Math.round(ingredients.reduce((sum, item) => sum + item.price, 0) * 100) / 100;
      }

      for (const { item, quantity } of stockRequirements) {
        if (!await deductStock(item._id, quantity, session)) throw Object.assign(new Error('An ingredient just sold out. Refresh your cart and try again.'), { status: 409 });
      }
      const [created] = await OrderModel.create([{
        user: req.user._id,
        items: orderItems,
        total,
        currency: (process.env.CURRENCY || 'SLE').toUpperCase(),
        paymentMethod,
        paymentStatus: paymentMethod === 'cash_on_delivery' ? 'cod_due' : 'demo_paid',
        ...(cart ? { delivery: cart.delivery } : {}),
        idempotencyKey,
        requestFingerprint: fingerprint,
      }], { session });
      order = created;
    });
    if (duplicate) return duplicateResponse(res, order);
    return res.status(201).json({
      order: publicOrder(order),
      duplicate: false,
      demonstration: paymentMethod === 'simulated_online',
      message: paymentMethod === 'simulated_online'
        ? 'Demonstration payment recorded. No real payment was processed.'
        : 'Cash on delivery selected. Payment is due when your order arrives.',
    });
  } catch (error) {
    if (error.code === 11000 && req.body?.idempotencyKey) {
      try {
        const cart = req.body.pizzas !== undefined ? validateCartCheckout(req.body) : null;
        const payload = cart ? cart.pizzas : validateCheckout(req.body);
        const order = await findIdempotentOrder(OrderModel, req.user._id, req.body.idempotencyKey, requestFingerprint(payload, req.body.paymentMethod, cart?.delivery));
        if (order) return duplicateResponse(res, order);
      } catch (duplicateError) { return next(duplicateError); }
    }
    next(error);
  } finally {
    if (session) await session.endSession();
  }
};

const createOrder = createOrderHandler();

module.exports = { createOrder, createOrderHandler, requestFingerprint, validateCatalogSelection, publicOrder };

