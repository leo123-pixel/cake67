"use client";

import Image from "next/image";
import { useState } from "react";

type GalleryImage = { url: string; alt: string };

type Props = {
  images: GalleryImage[];
  // Real photos (Natal): the photo fills the frame over a blurred copy of
  // itself. Otherwise the catalog cut-outs sit on the olive frame, as in the
  // prototype.
  photo: boolean;
};

// Product page photos: the large one plus thumbnails that switch it.
export function ProductGallery({ images, photo }: Props) {
  const [current, setCurrent] = useState(0);
  const shown = images[current] ?? images[0];

  if (!shown) {
    return (
      <div className="grid aspect-square place-items-center rounded-3xl bg-olive">
        <span className="text-linen/70">Sem foto</span>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {photo ? (
        <div className="relative aspect-square overflow-hidden rounded-3xl bg-cocoa">
          <Image
            src={shown.url}
            alt=""
            aria-hidden="true"
            fill
            sizes="(max-width: 768px) 30vw, 200px"
            className="scale-110 object-cover opacity-60 blur-2xl"
          />
          <Image
            key={shown.url}
            src={shown.url}
            alt={shown.alt}
            fill
            priority={current === 0}
            sizes="(max-width: 768px) 92vw, 520px"
            className="object-contain"
          />
        </div>
      ) : (
        <div className="grid aspect-square place-items-center rounded-3xl bg-olive p-6">
          <Image
            key={shown.url}
            src={shown.url}
            alt={shown.alt}
            width={520}
            height={520}
            priority={current === 0}
            className="aspect-square w-full object-contain"
          />
        </div>
      )}

      {images.length > 1 && (
        <div className="grid grid-cols-4 gap-2" role="group" aria-label="Fotos do produto">
          {images.map((image, index) => (
            <button
              key={image.url}
              type="button"
              onClick={() => setCurrent(index)}
              aria-label={`Ver foto ${index + 1} de ${images.length}`}
              aria-pressed={index === current}
              className={`overflow-hidden rounded-xl bg-olive outline-offset-2 transition ${
                index === current ? "ring-2 ring-olive ring-offset-2 ring-offset-linen" : "opacity-75 hover:opacity-100"
              }`}
            >
              <Image
                src={image.url}
                alt=""
                width={120}
                height={120}
                className={`aspect-square w-full ${photo ? "object-cover" : "object-contain p-1"}`}
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
