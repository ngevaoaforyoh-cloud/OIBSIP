const mongoose = require('mongoose');
const Pizza = require('../models/Pizza');
const Inventory = require('../models/Inventory');

const fail = (message, status = 400) => {
  throw Object.assign(new Error(message), { status });
};

const makeSlug = (name) => name
  .toLowerCase()
  .normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-|-$/g, '');

const validatePizzaInput = async (body) => {
  const { name, category, badge = '', description, image, ingredients } = body;

  if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80) {
    fail('Pizza name must contain 2–80 characters');
  }

  if (typeof category !== 'string' || !category.trim() || category.length > 40) {
    fail('Enter a valid pizza category');
  }

  if (typeof badge !== 'string' || badge.length > 40) {
    fail('Badge must not exceed 40 characters');
  }

  if (typeof description !== 'string' || !description.trim() || description.length > 500) {
    fail('Enter a description of up to 500 characters');
  }

  if (
    typeof image !== 'string' ||
    !/^https:\/\/.+/i.test(image.trim()) ||
    image.length > 1000
  ) {
    fail('Enter a valid HTTPS image URL');
  }

  if (
    !Array.isArray(ingredients) ||
    ingredients.length < 3 ||
    ingredients.length > 30 ||
    ingredients.some(id => !mongoose.isValidObjectId(id)) ||
    new Set(ingredients.map(String)).size !== ingredients.length
  ) {
    fail('Select 3–30 unique valid ingredients');
  }

  const records = await Inventory.find({
    _id: { $in: ingredients },
  });

  if (records.length !== ingredients.length) {
    fail('One or more selected ingredients do not exist');
  }

  for (const categoryName of ['base', 'sauce', 'cheese']) {
    if (records.filter(item => item.category === categoryName).length !== 1) {
      fail(`Select exactly one ${categoryName}`);
    }
  }

  if (records.some(item => !['base', 'sauce', 'cheese', 'veggie'].includes(item.category))) {
    fail('Invalid ingredient category');
  }

  return {
    name: name.trim(),
    category: category.trim(),
    badge: badge.trim(),
    description: description.trim(),
    image: image.trim(),
    ingredients: records.map(item => item._id),
  };
};

const formatPizza = (pizza) => {
  const ingredients = pizza.ingredients || [];

  const available = pizza.isAvailable &&
    ingredients.length > 0 &&
    ingredients.every(item => item && item.stock > 0);

  return {
    id: pizza.slug,
    _id: pizza._id,
    name: pizza.name,
    category: pizza.category,
    badge: pizza.badge,
    description: pizza.description,
    image: pizza.image,
    isAvailable: pizza.isAvailable,
    available,
    ingredients: ingredients.map(item => ({
      id: item._id,
      name: item.name,
      category: item.category,
      price: item.price,
      stock: item.stock,
    })),
    price: ingredients.reduce((sum, item) => sum + (item?.price || 0), 0),
  };
};

const getManagedPizzas = async (_req, res, next) => {
  try {
    const pizzas = await Pizza.find()
      .populate('ingredients', 'name category stock price')
      .sort({ createdAt: -1 });

    res.json(pizzas.map(formatPizza));
  } catch (error) {
    next(error);
  }
};

const createPizza = async (req, res, next) => {
  try {
    const data = await validatePizzaInput(req.body);
    const slug = makeSlug(data.name);

    if (!slug) fail('Pizza name cannot produce a valid identifier');

    const pizza = await Pizza.create({
      ...data,
      slug,
      isAvailable: true,
    });

    await pizza.populate('ingredients', 'name category stock price');

    res.status(201).json({
      message: 'Pizza added successfully',
      pizza: formatPizza(pizza),
    });
  } catch (error) {
    next(error);
  }
};

const updatePizza = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      fail('Invalid pizza ID');
    }

    const data = await validatePizzaInput(req.body);

    const pizza = await Pizza.findByIdAndUpdate(
      req.params.id,
      { $set: data },
      { new: true, runValidators: true }
    ).populate('ingredients', 'name category stock price');

    if (!pizza) {
      return res.status(404).json({ message: 'Pizza not found' });
    }

    res.json({
      message: 'Pizza updated successfully',
      pizza: formatPizza(pizza),
    });
  } catch (error) {
    next(error);
  }
};

const updatePizzaAvailability = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      fail('Invalid pizza ID');
    }

    if (typeof req.body.isAvailable !== 'boolean') {
      fail('Availability must be true or false');
    }

    const pizza = await Pizza.findByIdAndUpdate(
      req.params.id,
      { $set: { isAvailable: req.body.isAvailable } },
      { new: true, runValidators: true }
    );

    if (!pizza) {
      return res.status(404).json({ message: 'Pizza not found' });
    }

    res.json({
      message: 'Pizza availability updated',
      isAvailable: pizza.isAvailable,
    });
  } catch (error) {
    next(error);
  }
};

const deletePizza = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      fail('Invalid pizza ID');
    }

    const pizza = await Pizza.findByIdAndDelete(req.params.id);

    if (!pizza) {
      return res.status(404).json({ message: 'Pizza not found' });
    }

    res.json({ message: 'Pizza deleted successfully' });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getManagedPizzas,
  createPizza,
  updatePizza,
  updatePizzaAvailability,
  deletePizza,
};