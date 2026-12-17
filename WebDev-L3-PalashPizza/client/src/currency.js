const currencyFormatter = new Intl.NumberFormat('en-SL', {
  style: 'currency',
  currency: 'SLE',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export const formatMoney = (amount) => currencyFormatter.format(Number(amount) || 0);
