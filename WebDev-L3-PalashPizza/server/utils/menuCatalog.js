const MENU_RECIPES = [
  { id: 'red-green', name: 'The Red & Green', category: 'Vegetarian', badge: 'Palash pick', description: 'Classic marinara, mozzarella, bell peppers and red onion.', image: 'https://images.unsplash.com/photo-1574071318508-1cdbab80d002?auto=format&fit=crop&w=1000&q=85', ingredients: ['Classic Hand-Tossed', 'Classic Marinara', 'Mozzarella', 'Bell Peppers', 'Red Onions'] },
  { id: 'smoky-garden', name: 'Smoky Garden', category: 'Vegetarian', badge: 'Garden fresh', description: 'Smoky BBQ, cheddar, mushrooms and sweet corn on a thin crust.', image: 'https://images.unsplash.com/photo-1628840042765-356cda07504e?auto=format&fit=crop&w=1000&q=85', ingredients: ['Thin Crust', 'Smoky BBQ Sauce', 'Cheddar Blend', 'Mushrooms', 'Sweet Corn'] },
  { id: 'spicy-olive', name: 'Spicy Olive', category: 'Spicy', badge: 'A little heat', description: 'Cheese burst crust, arrabbiata, jalapeños and black olives.', image: 'https://images.unsplash.com/photo-1593560708920-61dd98c46a4e?auto=format&fit=crop&w=1000&q=85', ingredients: ['Cheese Burst Crust', 'Spicy Arrabbiata', 'Mozzarella', 'Jalapenos', 'Black Olives'] },
  { id: 'garlic-mushroom', name: 'Garlic & Mushroom', category: 'Vegetarian', badge: 'New', description: 'Creamy garlic Alfredo, mozzarella, mushrooms and parmesan.', image: 'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=1000&q=85', ingredients: ['Whole Wheat Crust', 'Creamy Garlic Alfredo', 'Mozzarella', 'Mushrooms', 'Parmesan'] },
  { id: 'corn-pepper', name: 'Corn & Pepper', category: 'Classic', badge: 'Colourful & bright', description: 'Sweet corn, bell peppers and cheddar with a bright marinara base.', image: 'https://images.unsplash.com/photo-1571407970349-bc81e7e96d47?auto=format&fit=crop&w=1000&q=85', ingredients: ['Classic Hand-Tossed', 'Classic Marinara', 'Cheddar Blend', 'Sweet Corn', 'Bell Peppers'] },
  { id: 'pesto-three-cheese', name: 'Pesto Three Cheese', category: 'Special', badge: 'New', description: 'Basil pesto layered with mozzarella, cheddar and parmesan.', image: 'https://images.unsplash.com/photo-1579751626657-72bc17010498?auto=format&fit=crop&w=1000&q=85', ingredients: ['Thin Crust', 'Basil Pesto', 'Mozzarella', 'Cheddar Blend', 'Parmesan'] },
];

const getMenuWithStock = (inventory) => MENU_RECIPES.map((recipe) => {
  const ingredients = recipe.ingredients.map((name) => inventory.find((item) => item.name === name));
  const available = ingredients.every((item) => item && item.stock > 0);
  return {
    id: recipe.id,
    name: recipe.name,
    category: recipe.category,
    badge: recipe.badge,
    description: recipe.description,
    image: recipe.image,
    ingredients: ingredients.filter(Boolean).map((item) => ({ id: item._id, name: item.name, category: item.category, price: item.price, stock: item.stock })),
    price: ingredients.filter(Boolean).reduce((sum, item) => sum + item.price, 0),
    available,
  };
});

module.exports = { MENU_RECIPES, getMenuWithStock };
