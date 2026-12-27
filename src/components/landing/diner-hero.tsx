"use client";

import Image, { type StaticImageData } from "next/image";
import { useRef, useState, type PointerEvent } from "react";
import { inr } from "@/lib/api-client";
import gulabPhoto from "@/assets/food/gulab-jamun.webp";
import paniPhoto from "@/assets/food/pani-puri.webp";
import vadaPhoto from "@/assets/food/vada-pav.webp";
import eatingGulab from "@/assets/hero/gulab-jamun.webp";
import eatingPani from "@/assets/hero/pani-puri.webp";
import eatingVada from "@/assets/hero/vada-pav.webp";
import { CravingBox } from "./craving-box";
import { PICTURED, type PicturedDish } from "./menu-data";

interface Plate {
  key: "vada" | "pani" | "gulab";
  dish: PicturedDish;
  /** The same diner in the same pose, so only the food appears to change. */
  eating: StaticImageData;
  photo: StaticImageData;
  ask: string;
}

const PLATES: Plate[] = [
  {
    key: "vada",
    dish: PICTURED.vada,
    eating: eatingVada,
    photo: vadaPhoto,
    ask: "ek garam vada pav",
  },
  {
    key: "pani",
    dish: PICTURED.pani,
    eating: eatingPani,
    photo: paniPhoto,
    ask: "pani puri, jaldi",
  },
  {
    key: "gulab",
    dish: PICTURED.gulab,
    eating: eatingGulab,
    photo: gulabPhoto,
    ask: "something sweet, gulab jamun?",
  },
];

export function DinerHero() {
  const [plate, setPlate] = useState(PLATES[0]!);
  const [text, setText] = useState("");
  const stage = useRef<HTMLDivElement>(null);
  const { dish } = plate;

  function pass(next: Plate) {
    setPlate(next);
    // Fill the box, but never over something the visitor typed.
    if (!text.trim() || PLATES.some((p) => p.ask === text)) setText(next.ask);
  }

  /** She leans towards the pointer. The CSS ignores this for touch and reduced motion. */
  function lean(e: PointerEvent) {
    const box = e.currentTarget.getBoundingClientRect();
    stage.current?.style.setProperty("--lean-x", `${(e.clientX - box.left) / box.width - 0.5}`);
    stage.current?.style.setProperty("--lean-y", `${(e.clientY - box.top) / box.height - 0.5}`);
  }

  return (
    <section aria-label="Order by chat" className="relative pb-8 text-on-field">
      <div
        ref={stage}
        onPointerMove={lean}
        className="diner-stage awning overflow-hidden bg-field px-5 pt-3 sm:px-8 lg:pt-6"
      >
        <div className="relative mx-auto flex h-full max-w-[76rem] flex-col">
          <h1 className="diner-title leading-[0.95] font-bold tracking-tight">
            <span>Just</span> <span>say</span> <br className="lg:hidden" />
            <span>you&rsquo;re</span> <span>hungry.</span>
          </h1>
          <p className="mt-4 text-lg leading-snug sm:max-w-[44ch] sm:text-xl lg:absolute lg:bottom-24 lg:left-0 lg:mt-0 lg:w-[calc((100%-var(--diner))/2-1rem)] lg:max-w-[21rem]">
            Twiggy Genie is food ordering by chat. Tell it what you feel like eating. It finds a
            dish that fits your diet, and orders only when you say yes.
          </p>

          <div className="diner pointer-events-none relative isolate mx-auto mt-5 shrink-0 lg:absolute lg:bottom-0 lg:left-1/2 lg:mt-0 lg:-translate-x-1/2">
            <div className="diner-in absolute inset-0">
              <div className="diner-lean absolute inset-0">
                {PLATES.map((p) => (
                  <Image
                    key={p.key}
                    src={p.eating}
                    alt={
                      p === plate
                        ? `A laughing woman in a marigold kurta about to eat ${p.dish.name.toLowerCase()} from a steel plate`
                        : ""
                    }
                    aria-hidden={p !== plate}
                    data-shown={p === plate}
                    priority={p === PLATES[0]}
                    loading={p === PLATES[0] ? undefined : "eager"}
                    fetchPriority={p === PLATES[0] ? "high" : "low"}
                    sizes="(min-width: 1024px) 48vw, (min-width: 640px) 28rem, 92vw"
                    className="diner-shot absolute inset-x-0 top-0 h-auto w-full"
                  />
                ))}
              </div>
            </div>
            <p
              key={plate.key}
              className="sticker absolute top-[7%] left-0 grid size-[5.75rem] place-content-center text-center leading-none font-bold text-on-marigold lg:top-[35%] lg:right-[-1%] lg:left-auto lg:size-32"
            >
              <span className="text-2xl tabular-nums lg:text-4xl">{inr(dish.price)}</span>
              <span className="mx-auto mt-1 max-w-[4.5rem] text-sm leading-none font-semibold lg:max-w-24 lg:text-base">
                {dish.name}
              </span>
            </p>
          </div>

          <fieldset className="absolute z-10 right-0 bottom-[calc(var(--diner)*0.96-12rem)] lg:bottom-24 lg:w-[calc((100%-var(--diner))/2-1rem)] lg:max-w-[18rem]">
            <legend className="mb-3 text-xl font-semibold max-lg:sr-only">Pass her a dish</legend>
            <div className="flex flex-col gap-2.5 lg:flex-row lg:gap-4">
              {PLATES.map((p) => (
                <label
                  key={p.key}
                  className="group relative block size-14 cursor-pointer rounded-full transition-[scale] duration-200 ease-out active:scale-95 has-focus-visible:outline-3 has-focus-visible:outline-offset-4 has-focus-visible:outline-on-field lg:size-[4.5rem]"
                >
                  <input
                    type="radio"
                    name="plate"
                    value={p.key}
                    checked={p === plate}
                    onChange={() => pass(p)}
                    className="sr-only"
                  />
                  <span className="sr-only">{p.dish.name}</span>
                  <Image
                    src={p.photo}
                    alt=""
                    sizes="6rem"
                    className="size-full rounded-full object-cover ring-2 ring-on-field/50 transition-[box-shadow,scale] duration-200 ease-out group-hover:scale-105 group-has-checked:ring-4 group-has-checked:ring-marigold"
                  />
                </label>
              ))}
            </div>
            <p className="mt-3 max-lg:hidden" aria-live="polite">
              {dish.name}, {dish.restaurant}, {dish.city}
            </p>
          </fieldset>
        </div>
      </div>
      <div className="absolute inset-x-5 bottom-0 mx-auto max-w-xl drop-shadow-lg sm:inset-x-8">
        <CravingBox placeholder="kuch chatpata, jaldi" state={[text, setText]} />
      </div>
    </section>
  );
}
