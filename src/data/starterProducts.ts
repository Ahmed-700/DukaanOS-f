/**
 * Common items per shop type, so a new shop can add 20–40 items in a minute.
 * No prices: they differ by city and change often, so the shopkeeper types their own.
 */
export interface StarterItem {
  name: string;
  category: string;
  unit: string;
}

const kirana: StarterItem[] = [
  { name: 'Atta 10kg', category: 'Staples', unit: 'bag' },
  { name: 'Atta 5kg', category: 'Staples', unit: 'bag' },
  { name: 'Sugar 1kg', category: 'Staples', unit: 'kg' },
  { name: 'Basmati rice 1kg', category: 'Staples', unit: 'kg' },
  { name: 'Daal chana 1kg', category: 'Staples', unit: 'kg' },
  { name: 'Daal masoor 1kg', category: 'Staples', unit: 'kg' },
  { name: 'Daal moong 1kg', category: 'Staples', unit: 'kg' },
  { name: 'Cooking oil 1L', category: 'Oil & ghee', unit: 'pc' },
  { name: 'Cooking oil 5L', category: 'Oil & ghee', unit: 'pc' },
  { name: 'Banaspati ghee 1kg', category: 'Oil & ghee', unit: 'pc' },
  { name: 'Salt 800g', category: 'Spices', unit: 'pc' },
  { name: 'Red chilli powder 200g', category: 'Spices', unit: 'pc' },
  { name: 'Haldi powder 200g', category: 'Spices', unit: 'pc' },
  { name: 'Garam masala 100g', category: 'Spices', unit: 'pc' },
  { name: 'Tea 190g', category: 'Tea & milk', unit: 'pc' },
  { name: 'Tea 950g', category: 'Tea & milk', unit: 'pc' },
  { name: 'Milk pack 1L', category: 'Tea & milk', unit: 'pc' },
  { name: 'Milk powder 390g', category: 'Tea & milk', unit: 'pc' },
  { name: 'Eggs (dozen)', category: 'Daily', unit: 'dozen' },
  { name: 'Bread large', category: 'Daily', unit: 'pc' },
  { name: 'Biscuits small pack', category: 'Snacks', unit: 'pc' },
  { name: 'Biscuits family pack', category: 'Snacks', unit: 'pc' },
  { name: 'Nimko 100g', category: 'Snacks', unit: 'pc' },
  { name: 'Instant noodles', category: 'Snacks', unit: 'pc' },
  { name: 'Soft drink 1.5L', category: 'Drinks', unit: 'pc' },
  { name: 'Soft drink 345ml', category: 'Drinks', unit: 'pc' },
  { name: 'Mineral water 1.5L', category: 'Drinks', unit: 'pc' },
  { name: 'Juice 200ml', category: 'Drinks', unit: 'pc' },
  { name: 'Washing powder 1kg', category: 'Household', unit: 'pc' },
  { name: 'Bath soap', category: 'Household', unit: 'pc' },
  { name: 'Dishwash bar', category: 'Household', unit: 'pc' },
  { name: 'Shampoo sachet', category: 'Household', unit: 'pc' },
  { name: 'Toothpaste', category: 'Household', unit: 'pc' },
  { name: 'Matchbox', category: 'Household', unit: 'pc' },
  { name: 'Mosquito coil', category: 'Household', unit: 'pack' },
];

const medical: StarterItem[] = [
  { name: 'Paracetamol 500mg (strip)', category: 'Pain & fever', unit: 'strip' },
  { name: 'Paracetamol syrup 60ml', category: 'Pain & fever', unit: 'pc' },
  { name: 'Ibuprofen 400mg (strip)', category: 'Pain & fever', unit: 'strip' },
  { name: 'ORS sachet', category: 'Stomach', unit: 'pc' },
  { name: 'Antacid tablets (strip)', category: 'Stomach', unit: 'strip' },
  { name: 'Antacid syrup 120ml', category: 'Stomach', unit: 'pc' },
  { name: 'Cough syrup 120ml', category: 'Cough & cold', unit: 'pc' },
  { name: 'Throat lozenges', category: 'Cough & cold', unit: 'pack' },
  { name: 'Antihistamine (strip)', category: 'Cough & cold', unit: 'strip' },
  { name: 'Multivitamin (strip)', category: 'Vitamins', unit: 'strip' },
  { name: 'Calcium + D3 (strip)', category: 'Vitamins', unit: 'strip' },
  { name: 'Glucose powder 100g', category: 'Vitamins', unit: 'pc' },
  { name: 'Bandage roll', category: 'First aid', unit: 'pc' },
  { name: 'Adhesive plasters (box)', category: 'First aid', unit: 'box' },
  { name: 'Cotton wool 50g', category: 'First aid', unit: 'pc' },
  { name: 'Antiseptic liquid 100ml', category: 'First aid', unit: 'pc' },
  { name: 'Antiseptic cream', category: 'First aid', unit: 'pc' },
  { name: 'Pain relief balm', category: 'First aid', unit: 'pc' },
  { name: 'Face masks (box)', category: 'Supplies', unit: 'box' },
  { name: 'Surgical gloves (pair)', category: 'Supplies', unit: 'pair' },
  { name: 'Syringe 3ml', category: 'Supplies', unit: 'pc' },
  { name: 'Digital thermometer', category: 'Devices', unit: 'pc' },
  { name: 'Baby diapers (pack)', category: 'Baby care', unit: 'pack' },
  { name: 'Baby wipes', category: 'Baby care', unit: 'pack' },
  { name: 'Hand sanitizer 100ml', category: 'Supplies', unit: 'pc' },
];

const general: StarterItem[] = [
  { name: 'Ball pen', category: 'Stationery', unit: 'pc' },
  { name: 'Pencil', category: 'Stationery', unit: 'pc' },
  { name: 'Eraser', category: 'Stationery', unit: 'pc' },
  { name: 'Notebook', category: 'Stationery', unit: 'pc' },
  { name: 'A4 paper (ream)', category: 'Stationery', unit: 'ream' },
  { name: 'Glue stick', category: 'Stationery', unit: 'pc' },
  { name: 'AA batteries (pair)', category: 'Electrical', unit: 'pair' },
  { name: 'LED bulb 12W', category: 'Electrical', unit: 'pc' },
  { name: 'Extension board', category: 'Electrical', unit: 'pc' },
  { name: 'Mobile charger', category: 'Mobile', unit: 'pc' },
  { name: 'Charging cable', category: 'Mobile', unit: 'pc' },
  { name: 'Earphones', category: 'Mobile', unit: 'pc' },
  { name: 'Mobile load card', category: 'Mobile', unit: 'pc' },
  { name: 'Shopping bags (pack)', category: 'Household', unit: 'pack' },
  { name: 'Tissue box', category: 'Household', unit: 'pc' },
  { name: 'Bath soap', category: 'Household', unit: 'pc' },
  { name: 'Washing powder 1kg', category: 'Household', unit: 'pc' },
  { name: 'Toothpaste', category: 'Household', unit: 'pc' },
  { name: 'Shampoo bottle', category: 'Household', unit: 'pc' },
  { name: 'Mineral water 1.5L', category: 'Drinks', unit: 'pc' },
  { name: 'Soft drink 345ml', category: 'Drinks', unit: 'pc' },
  { name: 'Biscuits small pack', category: 'Snacks', unit: 'pc' },
  { name: 'Chips small pack', category: 'Snacks', unit: 'pc' },
];

export const STARTER_LISTS: Record<'kirana' | 'medical' | 'general', { label: string; items: StarterItem[] }> = {
  kirana: { label: 'Kiryana / grocery', items: kirana },
  medical: { label: 'Medical store', items: medical },
  general: { label: 'General store', items: general },
};
