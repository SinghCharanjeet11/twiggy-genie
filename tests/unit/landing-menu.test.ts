import { describe, expect, it } from "vitest";
import { EXAMPLE, MUMBAI_MENU, PICTURED } from "@/components/landing/menu-data";
import dishes from "../../data/twiggy_genie_v1/dishes.json";
import restaurants from "../../data/twiggy_genie_v1/restaurants.json";

/** The landing page shows copied rows. If one is wrong, its allergy demo would be a lie. */
const row = (id: string) => {
  const dish = dishes.find((d) => d.id === id)!;
  return { dish, restaurant: restaurants.find((r) => r.id === dish.restaurant_id)! };
};

describe("landing page dishes", () => {
  it.each(MUMBAI_MENU)("$id $name matches the dataset", (shown) => {
    const { dish, restaurant } = row(shown.id);
    expect(shown).toEqual({
      id: dish.id,
      name: dish.name,
      restaurant: restaurant.name,
      price: dish.price,
      vegType: dish.veg_type,
      jainFriendly: dish.jain_friendly,
      allergens: dish.allergens,
    });
    expect(restaurant).toMatchObject({ city: "Mumbai", is_open: true });
  });

  it.each(Object.values(PICTURED))("$id $name matches the dataset", (shown) => {
    const { dish, restaurant } = row(shown.id);
    expect(shown).toEqual({
      id: dish.id,
      name: dish.name,
      restaurant: restaurant.name,
      city: restaurant.city,
      price: dish.price,
    });
  });

  it("orders a real dish in the example", () => {
    const { dish, restaurant } = row(EXAMPLE.id);
    expect(EXAMPLE).toEqual({
      id: dish.id,
      name: dish.name,
      restaurantId: restaurant.id,
      restaurant: restaurant.name,
      price: dish.price,
    });
    expect(restaurant.city).toBe("Bengaluru");
  });
});
