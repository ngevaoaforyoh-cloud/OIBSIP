const mongoose = require('mongoose');
const Inventory = require('../models/Inventory');
const Pizza = require('../models/Pizza');
const Order = require('../models/Order');
const { nextOrderState } = require('../utils/orderState');
const { restoreStockAtomically } = require('../utils/inventoryService');

const listInventory = async (_req, res, next) => {
  try {
    res.json(
      await Inventory.find()
        .select('name category stock threshold price')
        .sort({ category: 1, name: 1 })
    );
  } catch (error) {
    next(error);
  }
};

const listMenu = async (_req, res, next) => {
  try {
    const pizzas = await Pizza.find({ isAvailable: true })
      .populate('ingredients', 'name category stock price')
      .sort({ category: 1, name: 1 });

    const menu = pizzas.map((pizza) => {
      const ingredients = pizza.ingredients.filter(Boolean);

      const price = ingredients.reduce(
        (total, ingredient) => total + ingredient.price,
        0
      );

      const inStock = ingredients.every(
        (ingredient) => ingredient.stock > 0
      );

      return {
        id: pizza.slug,
        _id: pizza._id,
        name: pizza.name,
        category: pizza.category,
        badge: pizza.badge,
        description: pizza.description,
        image: pizza.image,
        price,
        available: inStock,
        ingredients: ingredients.map((ingredient) => ({
          id: ingredient._id,
          name: ingredient.name,
          category: ingredient.category,
          price: ingredient.price,
          stock: ingredient.stock,
        })),
      };
    });

    res.json(menu);
  } catch (error) {
    next(error);
  }
};

const listOrders = async (req, res, next) => {
  try {
    const filter = req.user.role === 'admin'
      ? {}
      : { user: req.user._id };

    res.json(
      await Order.find(filter)
        .populate('user', 'name email')
        .sort({ createdAt: -1 })
        .limit(100)
    );
  } catch (error) {
    next(error);
  }
};

const updateStatus = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid order id' });
    }

    const existing = await Order.findOne({
      _id: req.params.id,
      paymentStatus: { $in: ['cod_due', 'demo_paid', 'paid'] }
    });

    if (!existing) {
      return res.status(404).json({ message: 'Kitchen order not found' });
    }

    const nextStatus = nextOrderState(existing.status, req.body.status);

    if (!nextStatus) {
      return res.status(409).json({
        message: `Invalid transition from ${existing.status}`
      });
    }

    const order = await Order.findOneAndUpdate(
      {
        _id: existing._id,
        status: existing.status,
        paymentStatus: { $in: ['cod_due', 'demo_paid', 'paid'] }
      },
      { status: nextStatus },
      { new: true }
    );

    if (!order) {
      return res.status(409).json({
        message: 'Order changed concurrently; refresh and try again'
      });
    }

    res.json(order);
  } catch (error) {
    next(error);
  }
};

const createCancelOrderHandler = ({
  mongooseClient = mongoose,
  OrderModel = Order,
  restoreStock = restoreStockAtomically
} = {}) => async (req, res, next) => {
  let session;

  try {
    if (!mongooseClient.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid order id' });
    }

    const isAdmin = req.user.role === 'admin';

    const reason = typeof req.body?.reason === 'string'
      ? req.body.reason.trim().slice(0, 300)
      : null;

    session = await mongooseClient.startSession();

    let cancelledOrder;

    await session.withTransaction(async () => {
      const allowedStatuses = isAdmin
        ? ['received', 'in_kitchen']
        : ['received'];

      const filter = {
        _id: req.params.id,
        status: { $in: allowedStatuses },
        paymentStatus: { $ne: 'paid' }
      };

      if (!isAdmin) {
        filter.user = req.user._id;
      }

      const order = await OrderModel.findOneAndUpdate(
        filter,
        {
          $set: {
            status: 'cancelled',
            cancelledAt: new Date(),
            cancelledBy: req.user._id,
            cancelledByRole: isAdmin ? 'admin' : 'customer',
            cancellationReason: reason || null
          }
        },
        { returnDocument: 'after', session }
      );

      if (!order) {
        const existing = await OrderModel.findById(req.params.id)
          .session(session);

        if (!existing) {
          throw Object.assign(new Error('Order not found'), { status: 404 });
        }

        if (!isAdmin && String(existing.user) !== String(req.user._id)) {
          throw Object.assign(new Error('Order not found'), { status: 404 });
        }

        if (existing.paymentStatus === 'paid') {
          throw Object.assign(
            new Error('This paid order requires a refund review before cancellation'),
            { status: 409 }
          );
        }

        if (existing.status === 'cancelled') {
          throw Object.assign(
            new Error('This order has already been cancelled'),
            { status: 409 }
          );
        }

        if (
          existing.status === 'delivered' ||
          existing.status === 'sent_to_delivery'
        ) {
          throw Object.assign(
            new Error('This order can no longer be cancelled'),
            { status: 409 }
          );
        }

        if (!isAdmin && existing.status === 'in_kitchen') {
          throw Object.assign(
            new Error('Customers can only cancel orders before preparation begins'),
            { status: 403 }
          );
        }

        throw Object.assign(
          new Error('This order cannot be cancelled in its current state'),
          { status: 409 }
        );
      }

      const restorationRequirements = new Map();

      for (const item of order.items) {
        const itemQuantity = item.quantity || 1;

        if (!Number.isInteger(itemQuantity) || itemQuantity <= 0) {
          throw new Error('Invalid quantity found in order');
        }

        if (Array.isArray(item.ingredients) && item.ingredients.length > 0) {
          for (const ingredient of item.ingredients) {
            const ingredientId = String(ingredient.ingredient || '');
            const quantityPerPizza = ingredient.quantity ?? 1;

            if (
              !mongooseClient.isValidObjectId(ingredientId) ||
              !Number.isInteger(quantityPerPizza) ||
              quantityPerPizza <= 0
            ) {
              throw new Error('Invalid ingredient information in order');
            }

            const totalQuantity = quantityPerPizza * itemQuantity;

            restorationRequirements.set(
              ingredientId,
              (restorationRequirements.get(ingredientId) || 0) + totalQuantity
            );
          }
        } else if (item.ingredient) {
          const ingredientId = String(item.ingredient);

          if (!mongooseClient.isValidObjectId(ingredientId)) {
            throw new Error('Invalid ingredient information in order');
          }

          restorationRequirements.set(
            ingredientId,
            (restorationRequirements.get(ingredientId) || 0) + itemQuantity
          );
        } else {
          throw new Error(
            'Cannot restore inventory: order ingredient records are missing'
          );
        }
      }

      if (restorationRequirements.size === 0) {
        throw new Error('No inventory records were found to restore');
      }

      for (const [ingredientId, quantity] of restorationRequirements) {
        const restored = await restoreStock(
          ingredientId,
          quantity,
          session
        );

        if (!restored) {
          throw new Error(
            `Inventory restoration failed for ingredient ${ingredientId}`
          );
        }
      }

      cancelledOrder = order;
    });

    return res.json({
      message: 'Order cancelled and inventory restored successfully',
      order: cancelledOrder
    });

  } catch (error) {
    next(error);
  } finally {
    if (session) {
      await session.endSession();
    }
  }
};

const cancelOrder = createCancelOrderHandler();
const restock = async (req, res, next) => {
  try {
    const { stock, threshold } = req.body;

    if (
      !Number.isInteger(stock) ||
      stock < 0 ||
      stock > 100000 ||
      (threshold !== undefined &&
        (!Number.isInteger(threshold) || threshold < 0 || threshold > 100000))
    ) {
      return res.status(400).json({
        message: 'Stock and threshold must be valid nonnegative integers'
      });
    }

    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid ingredient id' });
    }

    const current = await Inventory.findById(req.params.id);

    if (!current) {
      return res.status(404).json({ message: 'Ingredient not found' });
    }

    const nextThreshold = threshold === undefined
      ? current.threshold
      : threshold;

    const update = {
      stock,
      lowStockAlertSent: stock >= nextThreshold
        ? false
        : current.lowStockAlertSent
    };

    if (threshold !== undefined) {
      update.threshold = threshold;
    }

    const item = await Inventory.findByIdAndUpdate(
      req.params.id,
      update,
      { new: true, runValidators: true }
    );

    res.json(item);
  } catch (error) {
    next(error);
  }
};

module.exports = {
  listInventory,
  listMenu,
  listOrders,
  updateStatus,
  cancelOrder,
  createCancelOrderHandler,
  restock
};