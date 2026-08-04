export function debounce(callback, delay = 150) {
  let timeoutId;

  return function (...args) {
    clearTimeout(timeoutId);
    timeoutId = setTimeout(() => callback.apply(this, args), delay);
  };
}

export async function waitForImages() {
  const images = [...document.images];

  await Promise.all(
    images.map(async (image) => {
      if (!image.complete) {
        await new Promise((resolve) => {
          image.addEventListener("load", resolve, {  once: true });
          image.addEventListener("error", resolve, { once: true });
        });
      }

      if (image.decode) {
        await image.decode().catch(() => {});
      }
    })
  );
}

export async function waitForAssets() {
  await Promise.all([
    waitForImages(),
    document.fonts?.ready ?? Promise.resolve()
  ]);
}
