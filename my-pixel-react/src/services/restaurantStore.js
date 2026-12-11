export const ORDERS_KEY = "heaven-hotel-orders";

export const menuItems = [
  { id: "avocado-toast", name: "Avocado toast", category: "Breakfast", price: 850, rating: "4.9", description: "Sourdough, smashed avocado, feta & chilli honey.", image: "https://images.unsplash.com/photo-1525351484163-7529414344d8?auto=format&fit=crop&w=700&q=80", badge: "Guest favourite" },
  { id: "pancakes", name: "Berry pancakes", category: "Breakfast", price: 780, rating: "4.8", description: "Fluffy buttermilk stacks with berries & maple.", image: "https://images.unsplash.com/photo-1528207776546-365bb710ee93?auto=format&fit=crop&w=700&q=80", badge: "Popular" },
  { id: "eggs-benedict", name: "Eggs benedict", category: "Breakfast", price: 950, rating: "4.9", description: "Poached eggs, hollandaise & toasted brioche.", image: "https://images.unsplash.com/photo-1608039829572-78524f79c4c7?auto=format&fit=crop&w=700&q=80", badge: "" },
  { id: "grilled-salmon", name: "Grilled salmon", category: "Mains", price: 1850, rating: "5.0", description: "Herb-crusted salmon, greens & lemon butter.", image: "https://images.unsplash.com/photo-1467003909585-2f8a72700288?auto=format&fit=crop&w=700&q=80", badge: "Chef's pick" },
  { id: "beef-burger", name: "House beef burger", category: "Mains", price: 1450, rating: "4.9", description: "Angus beef, aged cheddar & hand-cut fries.", image: "https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=700&q=80", badge: "Bestseller" },
  { id: "chicken-bowl", name: "Garden chicken bowl", category: "Mains", price: 1250, rating: "4.7", description: "Grilled chicken, grains, avocado & tahini.", image: "https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=700&q=80", badge: "" },
  { id: "margherita", name: "Margherita pizza", category: "Pizza", price: 1350, rating: "4.8", description: "San Marzano tomato, fior di latte & basil.", image: "https://images.unsplash.com/photo-1574071318508-1cdbab80d002?auto=format&fit=crop&w=700&q=80", badge: "Wood-fired" },
  { id: "chocolate-cake", name: "Chocolate fondant", category: "Desserts", price: 650, rating: "4.9", description: "Warm dark chocolate cake with vanilla cream.", image: "https://images.unsplash.com/photo-1578985545062-69928b1d9587?auto=format&fit=crop&w=700&q=80", badge: "" },
  { id: "lemon-tart", name: "Lemon tart", category: "Desserts", price: 550, rating: "4.7", description: "Buttery pastry, bright lemon curd & cream.", image: "https://images.unsplash.com/photo-1519915028121-7d3463d20b13?auto=format&fit=crop&w=700&q=80", badge: "New" },
  { id: "iced-coffee", name: "Vanilla iced latte", category: "Drinks", price: 450, rating: "4.8", description: "Double espresso, milk & house vanilla.", image: "https://images.unsplash.com/photo-1461023058943-07fcbe16d735?auto=format&fit=crop&w=700&q=80", badge: "" },
  { id: "fresh-juice", name: "Fresh passion juice", category: "Drinks", price: 350, rating: "4.8", description: "Freshly pressed passion fruit, served chilled.", image: "https://images.unsplash.com/photo-1600271886742-f049cd451bba?auto=format&fit=crop&w=700&q=80", badge: "Fresh" },
];

export function readStored(key, fallback) {
  const value = localStorage.getItem(key);
  if (value === null) return fallback;
  try {
    return JSON.parse(value);
  } catch {
    throw new Error("Saved restaurant data could not be read. Clear this site's browser storage and try again.");
  }
}
