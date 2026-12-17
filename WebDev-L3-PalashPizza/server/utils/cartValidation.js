const DELIVERY_FIELDS = ['name', 'phone', 'address', 'instructions'];

const validateCartCheckout = ({
  pizzas,
  delivery,
  paymentMethod,
  idempotencyKey
}) => {

  if (!Array.isArray(pizzas) || pizzas.length < 1 || pizzas.length > 12) {
    throw Object.assign(
      new Error('Add between one and twelve pizzas to your cart'),
      { status: 400 }
    );
  }

  const seen = new Set();

  const normalized = pizzas.map((pizza) => {

    if (
      !pizza ||
      typeof pizza !== 'object' ||
      Array.isArray(pizza) ||
      Object.keys(pizza).some(
        (key) => !['productId', 'quantity', 'ingredients'].includes(key)
      ) ||
      typeof pizza.productId !== 'string' ||
      !Number.isInteger(pizza.quantity) ||
      pizza.quantity < 1 ||
      pizza.quantity > 10
    ) {
      throw Object.assign(
        new Error('Each cart item must contain a menu product and a quantity from one to ten'),
        { status: 400 }
      );
    }

    let ingredients;

    // CUSTOM PIZZA VALIDATION
    if (pizza.productId === 'custom') {

      if (
        !Array.isArray(pizza.ingredients) ||
        pizza.ingredients.length < 3 ||
        pizza.ingredients.length > 30 ||
        pizza.ingredients.some(
          (id) => typeof id !== 'string' || !/^[a-f\d]{24}$/i.test(id)
        ) ||
        new Set(pizza.ingredients).size !== pizza.ingredients.length
      ) {
        throw Object.assign(
          new Error('Custom pizzas require unique valid ingredient selections'),
          { status: 400 }
        );
      }

      ingredients = [...pizza.ingredients].sort();

    }

    // DYNAMIC MONGODB PIZZA VALIDATION
    else {

      const validSlug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

      if (
        !validSlug.test(pizza.productId) ||
        pizza.ingredients !== undefined
      ) {
        throw Object.assign(
          new Error('Cart contains an invalid menu item or unsupported ingredient override'),
          { status: 400 }
        );
      }

    }

    const uniqueKey = `${pizza.productId}:${ingredients?.join(',') || ''}`;

    if (seen.has(uniqueKey)) {
      throw Object.assign(
        new Error('Combine identical pizzas into one cart quantity'),
        { status: 400 }
      );
    }

    seen.add(uniqueKey);

    return {
      productId: pizza.productId,
      quantity: pizza.quantity,
      ...(ingredients ? { ingredients } : {})
    };

  });

  // DELIVERY VALIDATION
  if (
    !delivery ||
    typeof delivery !== 'object' ||
    Array.isArray(delivery) ||
    Object.keys(delivery).some(
      (key) => !DELIVERY_FIELDS.includes(key)
    )
  ) {
    throw Object.assign(
      new Error('Delivery details are required and must contain supported fields only'),
      { status: 400 }
    );
  }

  const cleanDelivery = {
    name: typeof delivery.name === 'string' ? delivery.name.trim() : '',
    phone: typeof delivery.phone === 'string' ? delivery.phone.trim() : '',
    address: typeof delivery.address === 'string' ? delivery.address.trim() : '',
    instructions: typeof delivery.instructions === 'string'
      ? delivery.instructions.trim()
      : ''
  };

  if (
    cleanDelivery.name.length < 2 ||
    cleanDelivery.name.length > 80 ||
    !/^\+?[0-9][0-9 ().-]{5,19}$/.test(cleanDelivery.phone) ||
    cleanDelivery.address.length < 8 ||
    cleanDelivery.address.length > 300 ||
    cleanDelivery.instructions.length > 500
  ) {
    throw Object.assign(
      new Error('Enter a valid delivery name, phone number, and address'),
      { status: 400 }
    );
  }

  // PAYMENT VALIDATION
  if (
    !['cash_on_delivery', 'simulated_online'].includes(paymentMethod)
  ) {
    throw Object.assign(
      new Error('Choose cash on delivery or simulated online payment'),
      { status: 400 }
    );
  }

  // DUPLICATE ORDER PROTECTION
  if (
    typeof idempotencyKey !== 'string' ||
    !/^[\w-]{16,100}$/.test(idempotencyKey)
  ) {
    throw Object.assign(
      new Error('A valid checkout request key is required'),
      { status: 400 }
    );
  }

  return {
    pizzas: normalized,
    delivery: cleanDelivery
  };

};

module.exports = { validateCartCheckout };