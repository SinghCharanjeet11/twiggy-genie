import Image from "next/image";
import eating from "@/assets/hero/vada-pav.webp";

/** The landing page's diner in a round frame, with her hair over the top of it. Decorative. */
export function Diner({ className, sizes }: { className: string; sizes: string }) {
  return (
    <div className={`diner-in relative aspect-[10/11] overflow-hidden rounded-b-full ${className}`}>
      <div className="absolute inset-x-0 bottom-0 aspect-square rounded-full bg-[#1d6640]" />
      <Image
        src={eating}
        alt=""
        priority
        sizes={sizes}
        className="absolute top-0 left-1/2 w-[92%] max-w-none -translate-x-1/2"
      />
    </div>
  );
}
