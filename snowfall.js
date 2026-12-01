import { Snowfall } from "/assets/vendor/falling-snow/index.js";

function startSnowfall() {
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return;
  }
  try {
    new Snowfall({ count: 70, zIndex: 0 });
  } catch (err) {
    console.debug("Snowfall initialization:", err);
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", startSnowfall);
} else {
  startSnowfall();
}

