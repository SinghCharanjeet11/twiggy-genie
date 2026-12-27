import type { Allergen, City, Dish } from "@/core/domain/types";

/** Real rows from the dataset, copied so the landing page needs no database. A test keeps them honest. */
export interface MenuDish extends Pick<Dish, "vegType" | "jainFriendly"> {
  id: string;
  name: string;
  restaurant: string;
  price: number;
  allergens: Allergen[];
}

const dish = (
  id: string,
  name: string,
  restaurant: string,
  price: number,
  vegType: Dish["vegType"],
  allergens: Allergen[] = [],
  jainFriendly = false,
): MenuDish => ({ id, name, restaurant, price, vegType, allergens, jainFriendly });

export const MUMBAI_MENU: MenuDish[] = [
  dish("D0181", "Vada Pav", "Dosa Cafe 8", 143, "veg", ["gluten", "peanut"]),
  dish("D1827", "Masala Dosa", "Desi Kitchen 74", 341, "veg"),
  dish("D1376", "Prawn Curry", "Tadka Cafe 56", 706, "nonveg", ["shellfish"]),
  dish("D0182", "Pav Bhaji (Special)", "Dosa Cafe 8", 171, "veg", ["gluten", "dairy"]),
  dish("D0479", "Hyderabadi Chicken Biryani", "Green House 20", 341, "nonveg"),
  dish("D2429", "Idli Sambar", "Dosa Junction 98", 184, "veg", [], true),
  dish("D2277", "Veg Hakka Noodles", "Chaat Darbar 92", 228, "veg", ["gluten", "soy"]),
  dish("D1076", "Veg Dum Biryani", "Chaat Corner 44", 286, "veg", ["tree_nut"]),
  dish("D2276", "Egg Fried Rice", "Chaat Darbar 92", 286, "egg", ["egg", "soy"]),
  dish("D0326", "Millet Khichdi", "Urban Kitchen 14", 273, "veg", [], true),
  dish("D0777", "Fish Fry", "Dosa Point 32", 494, "nonveg"),
  dish("D2127", "Sprouts Chaat", "Tadka Co 86", 322, "veg", [], true),
];

export interface PicturedDish {
  id: string;
  name: string;
  restaurant: string;
  city: City;
  price: number;
}

export const PICTURED = {
  pani: {
    id: "D0103",
    name: "Pani Puri",
    restaurant: "Tadka Junction 5",
    city: "Pune",
    price: 143,
  },
  vada: { id: "D0181", name: "Vada Pav", restaurant: "Dosa Cafe 8", city: "Mumbai", price: 143 },
  biryani: {
    id: "D0276",
    name: "Hyderabadi Chicken Biryani",
    restaurant: "Desi House 12",
    city: "Chennai",
    price: 341,
  },
  gulab: {
    id: "D0751",
    name: "Gulab Jamun",
    restaurant: "Biryani Express 31",
    city: "Bengaluru",
    price: 187,
  },
} satisfies Record<string, PicturedDish>;

/** The dish in the example order. */
export const EXAMPLE = {
  id: "D2114",
  name: "Mysore Masala Dosa (Regular)",
  restaurantId: "R085",
  restaurant: "Sweet Corner 85",
  price: 272,
};
