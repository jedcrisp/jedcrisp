"use strict";

const installButton = document.getElementById("install-app");
const installGuide = document.getElementById("install-guide");
const standalone = window.matchMedia("(display-mode: standalone)");
const android = /Android/i.test(navigator.userAgent);
const appleMobile =
  /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const onPhone = android || appleMobile;
let installEvent;
let installed = false;

function showInstallControl() {
  installButton.hidden =
    installed || standalone.matches || navigator.standalone === true;
  if (installButton.hidden && installGuide.open) installGuide.close();
}

window.addEventListener("beforeinstallprompt", (event) => {
  if (android) {
    event.preventDefault();
    installEvent = event;
  }
});
window.addEventListener("appinstalled", () => {
  installed = true;
  installEvent = null;
  showInstallControl();
});
standalone.addEventListener("change", showInstallControl);

installButton.textContent = onPhone ? "Add to Home Screen" : "Get phone app";
document.getElementById("install-iphone").hidden = !appleMobile;
document.getElementById("install-android").hidden = !android;
document.getElementById("install-desktop").hidden = onPhone;
showInstallControl();

installButton.addEventListener("click", async () => {
  if (installEvent) {
    const request = installEvent;
    installEvent = null;
    try {
      await request.prompt();
      await request.userChoice;
      return;
    } catch {
      // A browser can withdraw its prompt. The manual install guide still works.
    }
  }
  installGuide.showModal();
});

if ("serviceWorker" in navigator && window.isSecureContext) {
  navigator.serviceWorker
    .register("/status/sw.js", { scope: "/status/" })
    .catch(() => {
      /* The online dashboard also works without offline storage. */
    });
}
