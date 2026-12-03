import { getSpriteUrls } from './championsData';

/** Carga una imagen con CORS habilitado; devuelve null si falla. */
export function loadImage(url) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/** Intenta cargar el primer sprite disponible de la cadena de fallbacks de una especie. */
export async function loadSprite(speciesId) {
  for (const url of getSpriteUrls(speciesId)) {
    const img = await loadImage(url);
    if (img) return img;
  }
  return null;
}

/** Traza un rectángulo con esquinas redondeadas en Canvas 2D. */
export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Recorta un texto con «…» para que no exceda `maxW` píxeles en el contexto actual. */
export function fitText(ctx, text, maxW) {
  if (ctx.measureText(text).width <= maxW) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxW) s = s.slice(0, -1);
  return `${s}…`;
}

/** Convierte un <canvas> a PNG y dispara su descarga en el navegador. */
export async function downloadCanvasPng(canvas, filename) {
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) return false;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

/** Convierte un nombre en un slug seguro para nombres de archivo. */
export function toFileSlug(name, fallback = 'equipo') {
  return (name || fallback).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || fallback;
}
