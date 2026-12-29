(function () {
  const body = document.body;
  const html = document.documentElement;
  const langSwitch = document.getElementById("lang-switch");
  const menuToggle = document.getElementById("menu-toggle");
  const navPanel = document.getElementById("nav-panel");
  const navGroups = Array.from(document.querySelectorAll(".nav-group"));
  const inquiryForms = Array.from(document.querySelectorAll(".js-inquiry-form"));
  const LANGUAGE_STORAGE_KEY = "iching-web:chosen-language";
  const titleText = {
    zh: body.dataset.titleZh || document.title,
    en: body.dataset.titleEn || document.title,
  };
  const fieldPlaceholders = {
    email: {
      zh: "请输入邮箱地址",
      en: "Email address",
    },
    message: {
      zh: "请简要说明合作、活动或咨询需求",
      en: "Briefly describe your collaboration, event, or advisory needs",
    },
    name: {
      zh: "请输入姓名",
      en: "Your name",
    },
    organization: {
      zh: "请输入机构或公司名称",
      en: "Institution or organization",
    },
    phone: {
      zh: "可填写电话或微信",
      en: "Phone or WeChat",
    },
    subject: {
      zh: "请填写项目主题",
      en: "Project subject",
    },
    timeline: {
      zh: "例如：4月中旬前需要方案",
      en: "Example: proposal needed before mid-April",
    },
  };
  const topicLabels = {
    zh: [
      "学术合作",
      "活动与讲座",
      "出版栏目",
      "Fellowship 计划",
      "咨询服务",
    ],
    en: [
      "Academic Collaboration",
      "Events and Lectures",
      "Publications",
      "Fellowship",
      "Consulting",
    ],
  };
  const topicLookup = {
    zh: {
      research: "学术合作",
      event: "活动与讲座",
      publication: "出版栏目",
      fellowship: "Fellowship 计划",
      consulting: "咨询服务",
    },
    en: {
      research: "Academic Collaboration",
      event: "Events and Lectures",
      publication: "Publications",
      fellowship: "Fellowship",
      consulting: "Consulting",
    },
  };
  const formMessages = {
    invalid: {
      zh: "请至少填写姓名、邮箱和留言内容。",
      en: "Please provide your name, email address, and message.",
    },
    preparing: {
      zh: "正在准备邮件草稿...",
      en: "Preparing your email draft...",
    },
    ready: {
      zh: "已为你生成邮件草稿。请在邮件客户端中附加 PDF、DOC、DOCX 等文件后发送至 ",
      en: "A draft email has been prepared. You can attach PDF, DOC, or DOCX files in your mail client before sending to ",
    },
    fallback: {
      zh: "如果未自动打开邮件客户端，请直接写信至 ",
      en: "If your email client did not open automatically, send your message directly to ",
    },
  };

  function buildMailDraft(payload, lang, recipient) {
    const topic = payload.topic || "";
    const topicLabel =
      topicLookup[lang][topic] ||
      payload.topic ||
      (lang === "zh" ? "学术联系" : "Academic Contact");
    const subject =
      lang === "zh"
        ? `学术来信｜${topicLabel}｜${payload.name}`
        : `Academic Inquiry | ${topicLabel} | ${payload.name}`;
    const lines =
      lang === "zh"
        ? [
            "您好，",
            "",
            "以下是通过网站整理的联系信息：",
            "",
            `姓名：${payload.name}`,
            `邮箱：${payload.email}`,
            `机构 / 公司：${payload.organization || "-"}`,
            `联系主题：${topicLabel}`,
            `来源页面：${payload.page || window.location.pathname}`,
            "",
            "留言内容：",
            payload.message,
            "",
            "如有论文、邀请函、项目说明或其他材料，我会在此邮件中附加 PDF、DOC、DOCX 等文件。",
          ]
        : [
            "Hello,",
            "",
            "The following message was prepared from the website:",
            "",
            `Name: ${payload.name}`,
            `Email: ${payload.email}`,
            `Institution / Organization: ${payload.organization || "-"}`,
            `Inquiry Type: ${topicLabel}`,
            `Source Page: ${payload.page || window.location.pathname}`,
            "",
            "Message:",
            payload.message,
            "",
            "I may attach manuscript files, invitations, project briefs, or other supporting documents in PDF, DOC, or DOCX format to this email.",
          ];

    return `mailto:${recipient}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(lines.join("\n"))}`;
  }

  function updatePlaceholders(lang) {
    Object.entries(fieldPlaceholders).forEach(([name, copy]) => {
      document.querySelectorAll(`[name="${name}"]`).forEach((field) => {
        field.placeholder = copy[lang];
      });
    });
  }

  function updateTopicText(lang) {
    document.querySelectorAll('select[name="topic"]').forEach((select) => {
      Array.from(select.options).forEach((option, index) => {
        if (topicLabels[lang][index]) {
          option.textContent = topicLabels[lang][index];
        }
      });
    });
  }

  function setLanguage(lang) {
    body.dataset.lang = lang;
    html.lang = lang === "zh" ? "zh-CN" : "en";
    document.title = titleText[lang];
    const home = document.querySelector(".breadcrumb a");
    if (home) home.textContent = lang === "zh" ? "首页" : "Home";
    document.querySelectorAll("img[data-alt-zh][data-alt-en]").forEach((image) => {
      image.alt = lang === "zh" ? image.dataset.altZh : image.dataset.altEn;
    });
    document.querySelector(".nav-links")?.setAttribute("aria-label", lang === "zh" ? "主导航" : "Main Navigation");
    updatePlaceholders(lang);
    updateTopicText(lang);

    if (langSwitch) {
      const label = langSwitch.querySelector(".action-face") || langSwitch;
      label.textContent = lang === "zh" ? "EN" : "中文";
      langSwitch.lang = lang === "zh" ? "en" : "zh-CN";
      langSwitch.setAttribute(
        "aria-label",
        lang === "zh" ? "EN — Switch to English" : "中文 — 切换到中文",
      );
    }
  }

  // Only a language-button click counts as a preference, even on old shared URLs.
  function getInitialLanguage() {
    // Storage may allow reads even after it refused to save the last switch.
    const fallback = window.history?.state?.[LANGUAGE_STORAGE_KEY];
    if (fallback === "zh" || fallback === "en") return fallback;
    try {
      return sessionStorage.getItem(LANGUAGE_STORAGE_KEY) === "zh" ? "zh" : "en";
    } catch {
      return "en";
    }
  }

  function rememberLanguage(lang) {
    const state = { ...window.history?.state };
    try {
      sessionStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
      if (!(LANGUAGE_STORAGE_KEY in state)) return;
      delete state[LANGUAGE_STORAGE_KEY];
    } catch {
      // Preserve this entry's choice on reload if the tab cannot save it.
      state[LANGUAGE_STORAGE_KEY] = lang;
    }
    try {
      window.history.replaceState(state, "");
    } catch {
      // Switching the current page still works without browser persistence.
    }
  }

  function removeLegacyLanguageParam() {
    if (!new URLSearchParams(window.location.search).has("lang")) return;
    if (window.location.protocol !== "http:" && window.location.protocol !== "https:") return;
    const url = new URL(window.location.href);
    url.searchParams.delete("lang");
    try {
      window.history.replaceState(window.history.state, "", url);
    } catch {
      // A restricted browser can leave the old URL visible without applying it.
    }
  }

  if (langSwitch) {
    langSwitch.addEventListener("click", () => {
      // Keep a linked event or research section in view when earlier text
      // changes height. Leave the reader alone if they have scrolled past it.
      const target = document.querySelector(".content-card:target, .research-page :target, .events-page :target");
      const heading = (target?.querySelector("h2, h3") ?? target)?.getBoundingClientRect();
      const keepTarget = heading && heading.bottom > document.querySelector(".site-header").offsetHeight &&
        heading.top < window.innerHeight;
      const nextLang = body.dataset.lang === "zh" ? "en" : "zh";
      setLanguage(nextLang);
      rememberLanguage(nextLang);
      if (keepTarget) target.scrollIntoView({ block: "start", behavior: "instant" });
    });
  }

  // Restore the current language when a page comes back from the history cache.
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) setLanguage(getInitialLanguage());
  });

  if (menuToggle && navPanel) {
    const compact = window.matchMedia("(max-width: 26em)");
    const current = navPanel.querySelector("a.is-current");
    current?.setAttribute("aria-current", "page");
    const hoverDelay = { open: 160, switch: 240, close: 340 };
    const openGroup = () => navPanel.querySelector(".nav-group.open");
    let pinned = null;
    let hoverTimer;

    function showGroup(active, pin = false) {
      clearTimeout(hoverTimer);
      pinned = pin ? active : null;
      navGroups.forEach((group) => {
        const open = group === active;
        group.classList.toggle("open", open);
        group.querySelector("[data-nav-toggle]")?.setAttribute("aria-expanded", String(open));
        // The closing panel may still be fading out. Its links are already inactive.
        const submenu = group.querySelector(".nav-submenu");
        if (submenu) submenu.inert = !open;
      });
    }

    function setMenu(open) {
      showGroup(null);
      navPanel.classList.toggle("open", open);
      menuToggle.setAttribute("aria-expanded", String(open));
    }

    menuToggle.addEventListener("click", () => setMenu(!navPanel.classList.contains("open")));

    function closeMenuAndFocusToggle() {
      setMenu(false);
      menuToggle.focus({ preventScroll: true });
    }

    langSwitch?.addEventListener("click", () => {
      if (compact.matches) closeMenuAndFocusToggle();
    });

    navGroups.forEach((group, index) => {
      const toggle = group.querySelector("[data-nav-toggle]");
      const submenu = group.querySelector(".nav-submenu");
      if (!toggle || !submenu) return;
      submenu.id ||= "submenu-" + index;
      toggle.setAttribute("aria-controls", submenu.id);

      toggle.addEventListener("click", () => {
        showGroup(pinned === group ? null : group, true);
      });
      group.addEventListener("pointerenter", (event) => {
        if (event.pointerType !== "mouse" || compact.matches || pinned) return;
        clearTimeout(hoverTimer);
        const open = openGroup();
        if (open === group || navPanel.querySelector(".nav-submenu :focus-visible")) return;
        // A diagonal path to a wide submenu can briefly cross another button.
        hoverTimer = setTimeout(() => showGroup(group), open ? hoverDelay.switch : hoverDelay.open);
      });
      group.addEventListener("pointerleave", (event) => {
        if (event.pointerType !== "mouse" || compact.matches || pinned) return;
        clearTimeout(hoverTimer);
        const open = openGroup();
        if (!open) return;
        hoverTimer = setTimeout(() => {
          if (!open.querySelector(".nav-submenu").contains(document.activeElement)) showGroup(null);
        }, hoverDelay.close);
      });
      group.addEventListener("focusout", (event) => {
        // Collapsing a stacked submenu on pointer-down moves the next target
        // before its click. Let the clicked button switch groups instead.
        if (compact.matches) return;
        if (group.classList.contains("open") && !group.contains(event.relatedTarget)) showGroup(null);
      });
    });

    document.addEventListener("click", (event) => {
      if (menuToggle.contains(event.target)) return;
      if (!navPanel.contains(event.target) || event.target.closest("a")) {
        setMenu(false);
      } else if (!event.target.closest(".nav-group")) {
        showGroup(null);
      }
    });

    document.addEventListener("focusin", (event) => {
      clearTimeout(hoverTimer);
      if (!menuToggle.contains(event.target) && !navPanel.contains(event.target)) setMenu(false);
    });

    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      clearTimeout(hoverTimer);
      const open = openGroup();
      if (open?.contains(document.activeElement)) {
        showGroup(null);
        open.querySelector("[data-nav-toggle]").focus();
      } else if (navPanel.classList.contains("open")) {
        closeMenuAndFocusToggle();
      } else if (open) {
        // A pointer-only hover must not steal keyboard focus on Escape.
        showGroup(null);
      }
    });

    compact.addEventListener("change", () => setMenu(false));
    // Initialize before readers can interact, even if images are still loading.
    setMenu(false);
    window.addEventListener("pageshow", (event) => {
      if (event.persisted) setMenu(false);
    });
    html.classList.add("nav-ready");
  }

  // Reloads can restore a scroll position without revealing the linked event.
  if (window.location.hash) {
    const target = document.getElementById(window.location.hash.slice(1));
    const record = target?.closest("details.event-past");
    if (record) record.open = true;
  }

  // Original image links remain usable without modal dialog support.
  const imageViewer = document.querySelector("dialog.cover-viewer");
  if (imageViewer?.showModal) {
    const imageName = document.getElementById(imageViewer.getAttribute("aria-labelledby"));
    const stage = imageViewer.querySelector(".photo-pan") ?? imageViewer;
    const hint = imageViewer.querySelector(".photo-hint");
    // Recheck the pan area after rotation or resizing. Keep the reader's pan
    // position until a newly opened or previously fitting photo needs centering.
    function fitPhoto(center) {
      if (!hint || !imageViewer.open) return;
      const overflow = stage.scrollWidth - stage.clientWidth;
      if (overflow > 0 && (center || hint.hidden)) stage.scrollLeft = overflow / 2;
      hint.hidden = overflow <= 0;
      stage.tabIndex = overflow > 0 ? 0 : -1;
    }
    if (hint) window.addEventListener("resize", () => fitPhoto(false));

    document.querySelectorAll(".book-covers a, .session-photo > a").forEach((link) => {
      link.setAttribute("aria-haspopup", "dialog");
      link.addEventListener("click", (event) => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        const caption = link.querySelector(".cover-caption")
          ?? document.getElementById(link.getAttribute("aria-describedby"));
        imageName.textContent = caption.innerText;
        stage.querySelector("img")?.remove();
        const image = link.querySelector("img").cloneNode();
        image.loading = "eager";
        stage.append(image);
        imageViewer.showModal();
        if (hint) {
          // The cloned image may not have its intrinsic width until it loads.
          if (image.complete) fitPhoto(true);
          else image.addEventListener("load", () => {
            if (image.isConnected) fitPhoto(true);
          }, { once: true });
        }
      });
    });
    imageViewer.addEventListener("click", (event) => {
      if (event.target === imageViewer) imageViewer.close();
    });
  }

  removeLegacyLanguageParam();
  setLanguage(getInitialLanguage());

  inquiryForms.forEach((form) => {
    const statusEl = form.querySelector(".form-status");
    const submitButton = form.querySelector('button[type="submit"]');

    form.addEventListener("submit", (event) => {
      event.preventDefault();

      const lang = body.dataset.lang || "en";
      const formData = new FormData(form);
      const payload = Object.fromEntries(formData.entries());
      payload.lang = lang;
      payload.page = form.dataset.page || window.location.pathname;
      const recipient = form.dataset.recipient || "info@ichingciv.org";

      if (!payload.name || !payload.email || !payload.message) {
        if (statusEl) {
          statusEl.textContent = formMessages.invalid[lang];
        }
        return;
      }

      if (statusEl) {
        statusEl.textContent = formMessages.preparing[lang];
      }

      if (submitButton) {
        submitButton.disabled = true;
        submitButton.setAttribute("aria-busy", "true");
      }

      const mailtoUrl = buildMailDraft(payload, lang, recipient);
      window.location.href = mailtoUrl;

      if (statusEl) {
        statusEl.textContent =
          formMessages.ready[lang] +
          recipient +
          " " +
          formMessages.fallback[lang] +
          recipient +
          (lang === "zh" ? "。" : ".");
      }

      form.reset();
      updatePlaceholders(lang);
      updateTopicText(lang);

      if (submitButton) {
        submitButton.disabled = false;
        submitButton.removeAttribute("aria-busy");
      }
    });
  });

  // Only the inner face moves. The link's hit area and keyboard outline stay put.
  function setupAttraction() {
    const fine = window.matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
    const headerFaces = document.querySelectorAll(".site-header .action-face, .brand-mark");
    const pageFaces = document.querySelectorAll("main .action-face");
    const radius = 28;
    const maxPull = 4;
    let active = null;
    let frame = 0;
    let point;

    function release() {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      active?.style.removeProperty("translate");
      active = null;
    }

    function update() {
      frame = 0;
      const { x, y, inHeader } = point;
      let closest = null;
      let distance = radius;
      let offset;
      for (const face of inHeader ? headerFaces : pageFaces) {
        const control = face.parentElement;
        const rect = control.getBoundingClientRect();
        if (!rect.width || !rect.height || rect.bottom < 0 || rect.top > innerHeight) continue;
        const dx = x - rect.left - rect.width / 2;
        const dy = y - rect.top - rect.height / 2;
        const gap = Math.hypot(Math.max(0, Math.abs(dx) - rect.width / 2),
          Math.max(0, Math.abs(dy) - rect.height / 2));
        if (gap >= distance) continue;
        // Fade the pull to zero at the edge of the approach zone.
        const strength = (1 - gap / radius) * Math.min(0.13, maxPull / (Math.hypot(dx, dy) || 1));
        distance = gap;
        closest = face;
        offset = (dx * strength).toFixed(2) + "px " + (dy * strength).toFixed(2) + "px";
        if (!gap) break;
      }
      if (closest !== active) release();
      active = closest;
      if (active && active.style.translate !== offset) active.style.translate = offset;
    }

    function track(event) {
      if (event.pointerType !== "mouse" || event.buttons || event.target.closest(".nav-links")) {
        release();
        return;
      }
      point = { x: event.clientX, y: event.clientY, inHeader: Boolean(event.target.closest(".site-header")) };
      if (!frame) frame = requestAnimationFrame(update);
    }

    function sync() {
      release();
      if (fine.matches) {
        document.addEventListener("pointermove", track, { passive: true });
      } else {
        document.removeEventListener("pointermove", track);
      }
    }

    fine.addEventListener("change", sync);
    sync();
    for (const type of ["pointerleave", "pointercancel", "keydown", "visibilitychange", "click"]) {
      document.addEventListener(type, release);
    }
    window.addEventListener("blur", release);
    window.addEventListener("resize", release);
    window.addEventListener("scroll", release, { passive: true, capture: true });
  }

  // Default visibility is always readable, including in print, find-in-page and
  // browsers without observers. Never animate a whole multi-screen article.
  function setupEntrances() {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reduce.matches || !("IntersectionObserver" in window)) return;
    const items = document.querySelectorAll([
      ".reveal", ".page-title", ".hero-meta-card",
      ".section-head", ".card-grid > .content-card", ".split-layout > *", ".contact-panel",
      ".about-intro", ".work-columns article", ".about-mission", ".chapter-heading",
      ".field-card", ".current-project", ".emerging-project", ".director",
      ".fellows-list", ".network-list", ".exchange-grid", ".page-section > .container > .content-card > h2",
    ].join(","));
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        if (!entry.target.matches(":target, :focus-within") && entry.boundingClientRect.top >= 0 &&
            entry.boundingClientRect.height < window.innerHeight) {
          entry.target.classList.add("arrived");
        }
      }
    });
    items.forEach(item => observer.observe(item));
    document.addEventListener("focusin", (event) => {
      event.target.closest(".arrived")?.classList.remove("arrived");
    });
    reduce.addEventListener("change", () => {
      observer.disconnect();
      items.forEach(item => item.classList.remove("arrived"));
    }, { once: true });
  }

  setupEntrances();
  setupAttraction();
})();
