// HT4U Analytics — shared site behavior (nav, tabs, pricing toggle, contact form)
(function () {
  "use strict";

  // Footer year
  const year = document.getElementById("year");
  if (year) year.textContent = new Date().getFullYear();

  // Mobile nav toggle
  const nav = document.querySelector(".nav");
  const toggle = document.querySelector(".nav__toggle");
  if (nav && toggle) {
    toggle.addEventListener("click", () => {
      const open = nav.classList.toggle("is-open");
      toggle.setAttribute("aria-expanded", String(open));
      toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    });
    nav.querySelectorAll(".nav__links a").forEach((a) =>
      a.addEventListener("click", () => {
        nav.classList.remove("is-open");
        toggle.setAttribute("aria-expanded", "false");
      })
    );
  }

  // Accessible tabs (arrow-key navigation per WAI-ARIA tabs pattern)
  document.querySelectorAll("[data-tabs]").forEach((root) => {
    const tabs = Array.from(root.querySelectorAll('[role="tab"]'));
    const select = (tab) => {
      tabs.forEach((t) => {
        const on = t === tab;
        t.setAttribute("aria-selected", String(on));
        t.tabIndex = on ? 0 : -1;
        document.getElementById(t.getAttribute("aria-controls")).hidden = !on;
      });
      tab.focus();
    };
    tabs.forEach((tab, i) => {
      tab.addEventListener("click", () => select(tab));
      tab.addEventListener("keydown", (e) => {
        if (e.key === "ArrowRight") select(tabs[(i + 1) % tabs.length]);
        if (e.key === "ArrowLeft") select(tabs[(i - 1 + tabs.length) % tabs.length]);
      });
    });
  });

  // Monthly / annual pricing switch
  const billing = document.getElementById("billing-switch");
  if (billing) {
    billing.addEventListener("click", () => {
      const annual = billing.getAttribute("aria-checked") !== "true";
      billing.setAttribute("aria-checked", String(annual));
      document.querySelectorAll("[data-monthly]").forEach((el) => {
        el.textContent = "$" + (annual ? el.dataset.annual : el.dataset.monthly);
      });
    });
  }

  // Contact form — client-side validation only.
  // TODO: point this at your form backend (e.g. CRM webhook, Formspree, Netlify Forms).
  const form = document.getElementById("contact-form");
  if (form) {
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const msg = form.querySelector(".form__msg");
      const name = form.elements.name.value.trim();
      const email = form.elements.email.value.trim();
      if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        msg.className = "form__msg form__msg--err";
        msg.textContent = "Please enter your name and a valid email address.";
        return;
      }
      msg.className = "form__msg form__msg--ok";
      msg.textContent = `Thanks, ${name}! We'll be in touch within one business day.`;
      form.reset();
    });
  }
})();
