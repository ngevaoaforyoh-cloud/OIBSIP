const Inventory = require('../models/Inventory');
const Pizza = require('../models/Pizza');
const { MENU_RECIPES } = require('./menuCatalog');

const seedPizzas = async () => {
  for (const recipe of MENU_RECIPES) {
    const ingredients = await Inventory.find({
      name: { $in: recipe.ingredients },
    }).select('_id name');

    const ingredientMap = new Map(
      ingredients.map(item => [item.name, item._id])
    );

    const missing = recipe.ingredients.filter(
      name => !ingredientMap.has(name)
    );

    if (missing.length) {
      throw new Error(
        `Cannot migrate ${recipe.name}. Missing ingredients: ${missing.join(', ')}`
      );
    }

    await Pizza.updateOne(
      { slug: recipe.id },
      {
        $setOnInsert: {
          slug: recipe.id,
          name: recipe.name,
          category: recipe.category,
          badge: recipe.badge,
          description: recipe.description.replace('jalapeÃ±os', 'jalapeños'),
          image: recipe.image,
          ingredients: recipe.ingredients.map(
            name => ingredientMap.get(name)
          ),
          isAvailable: true,
        },
      },
      { upsert: true }
    );
  }

  console.log('Pizza menu seeded/verified.');
};

module.exports = seedPizzas;