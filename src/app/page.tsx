import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { OrderCard, PreviewCard } from "@/components/chat/order-cards";
import { CravingBox } from "@/components/landing/craving-box";
import { DinerHero } from "@/components/landing/diner-hero";
import { MenuCheck } from "@/components/landing/menu-check";
import { EXAMPLE, PICTURED, type PicturedDish } from "@/components/landing/menu-data";
import { SiteNav } from "@/components/landing/site-nav";
import { LogoWordmark } from "@/components/logo";
import { inr } from "@/lib/api-client";
import biryani from "@/assets/food/biryani.webp";
import gulab from "@/assets/food/gulab-jamun.webp";
import pani from "@/assets/food/pani-puri.webp";
import bitten from "@/assets/food/vada-pav-bitten.webp";
import vada from "@/assets/food/vada-pav.webp";

const REPO = "https://github.com/SinghCharanjeet11/twiggy-genie";
const wrap = "mx-auto w-full max-w-7xl px-5 sm:px-8";
const h2 = "text-4xl leading-[1.05] font-bold tracking-tight text-balance sm:text-6xl";
/** The underline is drawn from the left on hover, and stays for keyboard focus. */
const navLink =
  "relative min-h-11 items-center px-4 whitespace-nowrap after:absolute after:inset-x-4 after:bottom-1.5 after:h-[3px] after:origin-left after:scale-x-0 after:rounded-full after:bg-marigold after:transition-transform after:duration-300 after:ease-out hover:after:scale-x-100 focus-visible:after:scale-x-100";

const LINE = {
  dish_id: EXAMPLE.id,
  name: EXAMPLE.name,
  quantity: 2,
  unit_price: EXAMPLE.price,
  line_total: EXAMPLE.price * 2,
};
const RESTAURANT = { id: EXAMPLE.restaurantId, name: EXAMPLE.restaurant };
const ADDRESS = { line: "Bengaluru city centre", city: "Bengaluru" };

const FAQ = [
  [
    "Will real food turn up?",
    "No. Twiggy is a demonstration with a made-up set of restaurants. The ordering, tracking and cancelling all work, but nobody is charged and nothing is delivered.",
  ],
  [
    "What if the AI gets it wrong?",
    "It can pick a dish you don't fancy. It can't pick one your profile rules out, and it can't place an order by itself. Those checks are ordinary code, outside the AI's reach.",
  ],
  [
    "Which allergies does it check?",
    "Dairy, gluten, soy, peanuts, tree nuts, egg and shellfish. If you mention any other, Genie tells you it can't check it.",
  ],
  [
    "Can I cancel?",
    "Yes, until the kitchen starts cooking. Tap Cancel on the order, or just tell Genie.",
  ],
  [
    "Do I need an account?",
    "Yes, so Genie can remember your diet and city. There are two demo accounts on the log-in page if you only want a look.",
  ],
] as const;

const FOOTER: Array<[string, Array<[string, string]>]> = [
  [
    "Look around",
    [
      ["Try it", "#try"],
      ["How it works", "#how"],
      ["Claude and Cursor", "#connect"],
    ],
  ],
  [
    "Order",
    [
      ["Sign up", "/signup"],
      ["Log in", "/login"],
      ["Demo accounts", "/login"],
    ],
  ],
  ["Project", [["Source code", REPO]]],
];

const CREDITS = [
  [
    "Pani puri",
    "Apoorva Jinka",
    "CC BY 2.0",
    "https://commons.wikimedia.org/wiki/File:Pani_puri_Gol_Gappa,_Foods_of_India.jpg",
  ],
  [
    "Vada pav on a plate",
    "Sharvarism",
    "CC BY-SA 4.0",
    "https://commons.wikimedia.org/wiki/File:Crunchy_Crispy_Vada_pav.jpg",
  ],
  [
    "Vada pav in Mumbai",
    "Jpatokal",
    "CC BY-SA 4.0",
    "https://commons.wikimedia.org/wiki/File:Aran_Vada_Pav_Mumbai.jpg",
  ],
  [
    "Chicken biryani",
    "Shehal Joseph",
    "CC BY-SA 3.0",
    "https://commons.wikimedia.org/w/index.php?curid=10799400",
  ],
  [
    "Gulab jamun",
    "Cabeza2000",
    "CC BY-SA 4.0",
    "https://commons.wikimedia.org/wiki/File:Gulab_jamun_(Gibraltar,_November_2020).jpg",
  ],
] as const;
const LICENCES: Record<string, string> = {
  "CC BY-SA 4.0": "https://creativecommons.org/licenses/by-sa/4.0/",
  "CC BY-SA 3.0": "https://creativecommons.org/licenses/by-sa/3.0/",
  "CC BY 2.0": "https://creativecommons.org/licenses/by/2.0/",
};

function Bubble({ from, children }: { from: "you" | "genie"; children: ReactNode }) {
  return (
    <p
      className={
        from === "you"
          ? "max-w-[85%] justify-self-end rounded-2xl rounded-br-sm bg-leaf px-4 py-2.5 text-lg text-on-leaf"
          : "max-w-[90%] justify-self-start rounded-2xl rounded-bl-sm bg-surface px-4 py-2.5 text-lg"
      }
    >
      {children}
    </p>
  );
}

/** One moment of an order. The cards are the app's own, shown but not clickable. */
function Moment({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <li className="rise grid content-start gap-5 [--rise:56px]">
      <div>
        <h3 className="text-2xl font-bold">{title}</h3>
        <p className="mt-1 text-lg">{text}</p>
      </div>
      <div inert data-ui className="grid gap-3">
        {children}
      </div>
    </li>
  );
}

function Dish({
  dish,
  photo,
  alt,
  className,
  ratio,
  sizes,
  biteY = "30%",
}: {
  dish: PicturedDish;
  photo: StaticImageData;
  alt: string;
  className: string;
  ratio: string;
  sizes: string;
  biteY?: string;
}) {
  return (
    <li className={`rise bite-more group [--rise:56px] ${className}`}>
      <div className={`bite overflow-hidden ${ratio}`} style={{ "--bite-y": biteY } as object}>
        <Image
          src={photo}
          alt={alt}
          sizes={sizes}
          className="drift size-full object-cover transition-[scale] duration-700 ease-out group-hover:scale-105"
        />
      </div>
      <p className="mt-3 text-xl font-semibold">
        {dish.name}, <span className="tabular-nums">{inr(dish.price)}</span>
      </p>
      <p className="text-muted">
        {dish.restaurant}, {dish.city}
      </p>
    </li>
  );
}

export default function Home() {
  return (
    <>
      <SiteNav />
      <main>
        <DinerHero />
        <section id="try" className={`${wrap} scroll-mt-6 py-24 sm:py-32`}>
          <div className="rise mb-12 grid gap-5 lg:grid-cols-12 lg:items-end lg:gap-8">
            <h2 className={`${h2} lg:col-span-7`}>Tell it what you can&rsquo;t eat.</h2>
            <p className="text-lg lg:col-span-5">
              Go on, tap a few. This is the same check that runs when Genie searches, fills your
              cart and places the order. The AI can&rsquo;t talk its way past it.
            </p>
          </div>
          <MenuCheck />
        </section>

        <section id="how" className="scroll-mt-0 bg-sunken py-24 sm:py-32">
          <div className={wrap}>
            <h2 className={`${h2} rise mb-14`}>Change your mind any time.</h2>
            <ol className="grid gap-14 lg:grid-cols-3 lg:gap-10">
              <Moment title="Ask" text="Say it the way you would to a friend who knows the menu.">
                <Bubble from="you">something spicy under ₹300 in 30 minutes, no peanuts</Bubble>
                <Bubble from="genie">
                  Mysore Masala Dosa from Sweet Corner 85: ₹272, about 20 minutes. Shall I place it?
                </Bubble>
              </Moment>
              <Moment title="Change it" text="Genie remembers, and shows you the new total.">
                <Bubble from="you">make it two</Bubble>
                <PreviewCard
                  preview={{
                    confirmation_id: "example",
                    expires_at: "2026-12-25T14:10:00Z",
                    restaurant: RESTAURANT,
                    items: [LINE],
                    total: LINE.line_total,
                    eta_minutes: 20,
                    delivery_address: ADDRESS,
                    warnings: [],
                    requires_high_value_confirmation: false,
                    next_step: "",
                  }}
                />
              </Moment>
              <Moment title="Say yes" text="Then follow it from the kitchen to your door.">
                <Bubble from="you">haan, kar do</Bubble>
                <OrderCard
                  live={false}
                  initial={{
                    order_id: "example",
                    status: "PREPARING",
                    restaurant: RESTAURANT,
                    items: [LINE],
                    total: LINE.line_total,
                    placed_at: "2026-12-25T14:00:00Z",
                    eta_minutes_remaining: 16,
                    expected_delivery_at: "2026-12-25T14:20:00Z",
                    timeline: [
                      { status: "PLACED", at: "2026-12-25T14:00:00Z", reached: true },
                      { status: "ACCEPTED", at: "2026-12-25T14:01:00Z", reached: true },
                      { status: "PREPARING", at: "2026-12-25T14:03:00Z", reached: true },
                      { status: "OUT_FOR_DELIVERY", at: "2026-12-25T14:14:00Z", reached: false },
                      { status: "DELIVERED", at: "2026-12-25T14:20:00Z", reached: false },
                    ],
                    can_cancel: false,
                    delivery_address: ADDRESS,
                  }}
                />
              </Moment>
            </ol>
          </div>
        </section>

        <section className="bg-marigold text-on-marigold">
          <div className="grid lg:grid-cols-2">
            <div className="flex flex-col justify-center px-5 py-20 sm:px-8 lg:py-28 lg:pr-16 lg:pl-[max(2rem,calc((100vw-80rem)/2+2rem))]">
              <h2 className={`${h2} rise`}>Nothing is ordered until you say yes.</h2>
              <dl className="mt-10 grid gap-7 text-lg">
                {[
                  [
                    "One yes, one order",
                    "Tap twice or lose signal halfway: it is still one order.",
                  ],
                  [
                    "A changed cart needs a new yes",
                    "Add a dish and the old preview stops working. The same goes after 10 minutes.",
                  ],
                  [
                    "Above ₹2,000, it asks twice",
                    "Big orders take a second yes, in a second message.",
                  ],
                ].map(([term, text]) => (
                  <div key={term} className="rise">
                    <dt className="text-2xl font-bold">{term}</dt>
                    <dd className="mt-1 max-w-[46ch]">{text}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <div className="min-h-[70vw] overflow-hidden lg:min-h-0">
              <Image
                src={bitten}
                alt="A hand holding a half-eaten vada pav on a street in Mumbai"
                sizes="(min-width: 1024px) 50vw, 100vw"
                className="drift size-full object-cover"
              />
            </div>
          </div>
        </section>

        <section className={`${wrap} py-24 sm:py-32`}>
          <div className="rise mb-12 grid gap-5 lg:grid-cols-12 lg:items-end lg:gap-8">
            <h2 className={`${h2} lg:col-span-7`}>Dosa to dessert, in six cities.</h2>
            <p className="text-lg lg:col-span-5">
              3,000 dishes from 120 kitchens in Bengaluru, Mumbai, Delhi, Hyderabad, Pune and
              Chennai: South and North Indian, biryani, street food, Chinese, seafood, healthy bowls
              and sweets.
            </p>
          </div>
          <ul className="grid gap-x-8 gap-y-12 sm:grid-cols-12">
            <Dish
              dish={PICTURED.biryani}
              photo={biryani}
              alt="Chicken biryani with a spiced chicken leg and a boiled egg"
              className="sm:col-span-7"
              ratio="aspect-[3/2]"
              sizes="(min-width: 640px) 58vw, 100vw"
            />
            <Dish
              dish={PICTURED.vada}
              photo={vada}
              alt="Vada pav on a red plate with chilli chutney"
              className="sm:col-span-5"
              ratio="aspect-square sm:aspect-auto sm:h-[calc(100%-5rem)]"
              sizes="(min-width: 640px) 42vw, 100vw"
              biteY="62%"
            />
            <Dish
              dish={PICTURED.gulab}
              photo={gulab}
              alt="Two gulab jamuns in syrup, topped with almonds"
              className="sm:col-span-5"
              ratio="aspect-[4/3]"
              sizes="(min-width: 640px) 42vw, 100vw"
              biteY="55%"
            />
            <Dish
              dish={PICTURED.pani}
              photo={pani}
              alt="A tray of pani puri with spiced potato and chutneys"
              className="sm:col-span-7"
              ratio="aspect-[4/3] sm:aspect-auto sm:h-[calc(100%-5rem)]"
              sizes="(min-width: 640px) 58vw, 100vw"
              biteY="35%"
            />
          </ul>
        </section>

        <section className="bg-sunken py-24 sm:py-32">
          <div className={`${wrap} grid gap-12 lg:grid-cols-12 lg:gap-8`}>
            <div className="rise lg:col-span-5">
              <h2 className={h2}>Hindi, English ya dono.</h2>
              <p className="mt-5 max-w-[42ch] text-lg">
                Type it or tap the mic and say it. Genie answers in the language you used, and can
                read its replies aloud.
              </p>
            </div>
            <ul className="grid gap-4 lg:col-span-7">
              {[
                ["bhai kuch chatpata khana hai", "It hears: something spicy."],
                ["300 ke andar, jaldi chahiye", "It hears: under ₹300, and soon."],
                ["ek aur kar do", "It hears: one more of the same."],
                ["हाँ, ऑर्डर कर दो", "It hears: yes, place the order."],
              ].map(([said, heard], i) => (
                <li
                  key={said}
                  className={`rise grid gap-1 rounded-2xl rounded-bl-sm bg-surface px-6 py-4 ${i % 2 ? "sm:ml-16" : "sm:mr-16"}`}
                >
                  <span className="text-2xl font-semibold sm:text-3xl">{said}</span>
                  <span className="text-lg text-muted">{heard}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="connect" className={`${wrap} scroll-mt-0 py-24 sm:py-32`}>
          <div className="grid items-center gap-12 lg:grid-cols-12 lg:gap-8">
            <div className="rise lg:col-span-6">
              <h2 className={h2}>Or order from Claude or Cursor.</h2>
              <p className="mt-5 max-w-[50ch] text-lg">
                Twiggy is also an MCP server, so an assistant you already use can search, fill a
                cart, order and track. It gets the same 11 tools as Genie and meets the same checks.
              </p>
              <p className="mt-4 max-w-[50ch] text-lg">
                <Link
                  href="/signup"
                  className="font-semibold text-leaf underline underline-offset-4"
                >
                  Create an account
                </Link>
                , make a token under Profile &gt; Assistants, and paste this into your
                assistant&rsquo;s settings. For Claude,{" "}
                <Link
                  href="/guide"
                  className="font-semibold text-leaf underline underline-offset-4"
                >
                  watch the short guide
                </Link>
                .
              </p>
            </div>
            <pre className="rise whitespace-pre-wrap wrap-anywhere rounded-2xl bg-field p-6 text-[0.9375rem] leading-relaxed text-on-field lg:col-span-6">
              <code>{`{
  "mcpServers": {
    "twiggy": {
      "url": "https://twiggy-genie-five-delta.vercel.app/mcp",
      "headers": {
        "Authorization": "Bearer tg_live_..."
      }
    }
  }
}`}</code>
            </pre>
          </div>
        </section>

        <section className={`${wrap} pb-24 sm:pb-32`}>
          <div className="grid gap-10 lg:grid-cols-12 lg:gap-8">
            <h2 className={`${h2} rise lg:col-span-4`}>Fair questions.</h2>
            <div className="grid gap-2 lg:col-span-8">
              {FAQ.map(([q, a], i) => (
                <details key={q} open={i === 0} className="faq rise group rounded-xl bg-surface">
                  <summary className="flex min-h-16 list-none items-center justify-between gap-4 rounded-xl px-6 py-4 text-xl font-semibold transition-colors duration-150 hover:bg-sunken [&::-webkit-details-marker]:hidden">
                    {q}
                    <span
                      aria-hidden
                      className="text-3xl leading-none text-leaf transition-transform duration-200 group-open:rotate-45"
                    >
                      +
                    </span>
                  </summary>
                  <p className="max-w-[62ch] px-6 pb-6 text-lg">{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-field text-on-field">
        <div className={`${wrap} py-20 sm:py-28`}>
          <div className="grid gap-8 lg:grid-cols-12 lg:items-end">
            <h2 className={`${h2} rise lg:col-span-6`}>So, what are you hungry for?</h2>
            <div className="lg:col-span-6">
              <CravingBox />
            </div>
          </div>
          <LogoWordmark className="mt-24 h-auto w-full" />
          <div className="mt-16 grid gap-12 text-lg lg:grid-cols-12 lg:gap-8">
            <nav
              aria-label="Footer"
              className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:col-span-7"
            >
              {FOOTER.map(([title, links]) => (
                <div key={title}>
                  <h3 className="text-xl font-bold">{title}</h3>
                  <ul className="mt-2">
                    {links.map(([label, href]) => (
                      <li key={label}>
                        <Link href={href} className={`${navLink} -mx-4 inline-flex`}>
                          {label}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </nav>
            <div className="lg:col-span-5">
              <p>
                A project by Charanjeet Singh for India AI Open. Restaurants, prices and deliveries
                are simulated.
              </p>
              <details className="faq group mt-3">
                <summary className="inline-flex min-h-11 list-none items-center gap-2 underline-offset-4 hover:underline [&::-webkit-details-marker]:hidden">
                  Photo credits
                  <span
                    aria-hidden
                    className="text-2xl leading-none text-marigold transition-transform duration-200 group-open:rotate-45"
                  >
                    +
                  </span>
                </summary>
                <ul className="grid gap-1 pb-2 text-base">
                  {CREDITS.map(([what, who, licence, href]) => (
                    <li key={what}>
                      <a href={href} className="underline underline-offset-2">
                        {what}
                      </a>{" "}
                      by {who},{" "}
                      <a href={LICENCES[licence]} className="underline underline-offset-2">
                        {licence}
                      </a>
                    </li>
                  ))}
                  <li>Cropped, and shown as examples of the dish.</li>
                  <li>
                    The laughing diner isn&rsquo;t a real person. She was made with Google Flow.
                  </li>
                </ul>
              </details>
            </div>
          </div>
        </div>
      </footer>
    </>
  );
}
