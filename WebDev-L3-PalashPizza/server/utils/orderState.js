const ORDER_STATES = ['received', 'in_kitchen', 'sent_to_delivery', 'delivered'];

const nextOrderState = (current, requested) => {
  const currentIndex = ORDER_STATES.indexOf(current);
  return currentIndex >= 0 && ORDER_STATES[currentIndex + 1] === requested ? requested : null;
};

module.exports = { ORDER_STATES, nextOrderState };
