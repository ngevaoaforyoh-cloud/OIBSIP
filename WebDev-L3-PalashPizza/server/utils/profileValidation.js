const validateProfile = ({ name, phone, savedAddresses, preferredPaymentMethod }) => {
  const cleanName = typeof name === 'string' ? name.trim() : '';
  const cleanPhone = typeof phone === 'string' ? phone.trim() : '';
  if (cleanName.length < 2 || cleanName.length > 80 || !/^\+?[0-9][0-9 ().-]{5,19}$/.test(cleanPhone)) throw Object.assign(new Error('Enter a valid name and phone number'), { status: 400 });
  if (!Array.isArray(savedAddresses) || savedAddresses.length > 5 || savedAddresses.some((item) => !item || typeof item !== 'object' || Array.isArray(item) || Object.keys(item).some((key) => !['label', 'address'].includes(key)) || typeof item.label !== 'string' || item.label.trim().length < 1 || item.label.trim().length > 40 || typeof item.address !== 'string' || item.address.trim().length < 8 || item.address.trim().length > 300)) throw Object.assign(new Error('Saved addresses must include a label and a valid address (up to five)'), { status: 400 });
  if (!['cash_on_delivery', 'simulated_online'].includes(preferredPaymentMethod)) throw Object.assign(new Error('Choose a supported preferred payment method'), { status: 400 });
  return { name: cleanName, phone: cleanPhone, savedAddresses: savedAddresses.map(item => ({ label: item.label.trim(), address: item.address.trim() })), preferredPaymentMethod };
};

module.exports = { validateProfile };
